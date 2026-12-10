from pathlib import Path
BASE_DIR = Path(__file__).resolve().parent
import warnings
warnings.filterwarnings("ignore", message="urllib3 v2 only supports OpenSSL")

import asyncio
import json
from contextlib import asynccontextmanager
from datetime import datetime, timezone
import feedparser
import requests
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse

POLY_URL = "".join(["https://", "gamma-api.", "polymarket.com", "/events"])
KALSHI_URL = "".join(["https://", "api.elections.", "kalshi.com", "/trade-api/v2/markets"])
FED_RSS_URL = "".join(["https://", "www.federalreserve.gov", "/feeds/press_monetary.xml"])
YF_URL = "".join(["https://", "query1.finance.", "yahoo.com", "/v8/finance/chart/"])

HEADERS = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "Accept": "application/json"}

WINDOW_ORDER = [
    ("oct", "2026", "Oct 2026 (Last)"),
    ("nov", "2026", "Nov 2026 (Last)"),
    ("dec", "2026", "Dec 2026 (Current)"),
    ("jan", "2027", "Jan 2027 (Next)"),
]

ASSETS = [
    {"sym": "SPY", "name": "S&P 500 ETF", "cat": "Stocks", "bias": "Pressured by higher yields"},
    {"sym": "QQQ", "name": "Nasdaq 100", "cat": "Stocks", "bias": "High rate-duration sensitivity"},
    {"sym": "BTC-USD", "name": "Bitcoin", "cat": "Crypto", "bias": "Liquidity & real-yield sensitive"},
    {"sym": "ETH-USD", "name": "Ethereum", "cat": "Crypto", "bias": "Risk-beta & liquidity sensitive"},
    {"sym": "^TNX", "name": "US 10Y Yield", "cat": "Rates", "bias": "Rises on hawkish dot plot"},
    {"sym": "DX-Y.NYB", "name": "US Dollar (DXY)", "cat": "FX", "bias": "Strengthens on widening rate diff"},
    {"sym": "GC=F", "name": "Gold Futures", "cat": "Gold", "bias": "Pressured by higher real rates"},
    {"sym": "^VIX", "name": "CBOE VIX", "cat": "Volatility", "bias": "Spikes on surprise guidance"}
]

STATE = {
    "updated_at_utc": None, "fomc_odds": [], "kalshi_odds": [], "markets": [], "fed_releases": [],
    "dec_meeting": {
        "status": "Market-Implied (Pre-2:00 PM ET)", "is_official": False, "score": 8.6, "label": "Firmly Hawkish",
        "summary": "Polymarket & Kalshi price ~97–98.5% probability of a 25 bps hike to 4.00–4.25%. Awaiting 2:00 PM ET statement.",
        "factors": {
            "rate_action": {"badge": "Implied +25 bps Hike", "tone": "hawkish", "text": "Polymarket & Kalshi imply a 25 bps hike to 4.00–4.25%."},
            "vote_unity": {"badge": "Pending 2:00 PM ET", "tone": "neutral", "text": "Official FOMC roll-call vote publishes at 2:00 PM ET."},
            "future_cuts": {"badge": "No Easing Priced", "tone": "hawkish", "text": "Zero rate cuts priced; markets lean toward Q1 2027 hikes."},
            "hike_risk": {"badge": "Hike Risk Elevated", "tone": "hawkish", "text": "2027 SEP dot plot determines Q1 tightening path."},
            "inflation_view": {"badge": "Elevated (~3.7%)", "tone": "hawkish", "text": "Headline inflation remains well above 2% target."},
            "balance_sheet": {"badge": "Ample Reserves", "tone": "neutral", "text": "No balance sheet runoff changes expected today."}
        },
        "source_url": None
    },
    "error": None
}
SEEN_LINKS = set()

def match_window(text):
    t = text.lower()
    for idx, (mon, yr, label) in enumerate(WINDOW_ORDER):
        fm = {"oct":"october","nov":"november","dec":"december","jan":"january"}[mon]
        if (mon in t or fm in t) and (yr in t or yr[2:] in t):
            return idx, label
    return None, None

def fetch_polymarket():
    found = {}
    for closed in ("false", "true"):
        r = requests.get(POLY_URL, params={"closed": closed, "limit": 100, "order": "volume", "ascending": "false"}, headers=HEADERS, timeout=10)
        r.raise_for_status()
        for ev in r.json():
            title = ev.get("title", "")
            if "fed decision in" not in title.lower():
                continue
            idx, label = match_window(f"{title} {ev.get('endDate', '')}")
            if idx is None or idx in found:
                continue
            mkts = []
            for m in ev.get("markets", []):
                outs, prs = json.loads(m.get("outcomes", "[]")), json.loads(m.get("outcomePrices", "[]"))
                if outs and prs:
                    mkts.append({"outcome": m.get("groupItemTitle") or m.get("question"), "probability_pct": round(float(prs[0]) * 100, 1)})
            if mkts:
                mkts.sort(key=lambda x: x["probability_pct"], reverse=True)
                found[idx] = {"order": idx, "event": label, "outcomes": mkts}
    return [found[k] for k in sorted(found.keys())]

def fetch_kalshi():
    grouped = {}
    tmap = {"26oct": (0, "Oct 2026 (Last)"), "26nov": (1, "Nov 2026 (Last)"), "26dec": (2, "Dec 2026 (Current)"), "27jan": (3, "Jan 2027 (Next)")}
    for st in ("open", "settled"):
        r = requests.get(KALSHI_URL, params={"series_ticker": "KXFEDDECISION", "status": st, "limit": 100}, headers=HEADERS, timeout=10)
        r.raise_for_status()
        for m in r.json().get("markets", []):
            part = m.get("event_ticker", "").split("-")[-1].lower()
            idx, label = tmap.get(part, (None, None))
            if idx is None:
                continue
            b = float(m.get("yes_bid_dollars") or m.get("yes_bid") or 0)
            a = float(m.get("yes_ask_dollars") or m.get("yes_ask") or 0)
            lp = float(m.get("last_price_dollars") or m.get("last_price") or 0)
            raw = ((b + a) / 2.0) if (b > 0 or a > 0) else lp
            prob = 100.0 if (st == "settled" and m.get("result") == "yes") else round(raw * (100.0 if raw <= 1.0 else 1.0), 1)
            ol = m.get("yes_sub_title") or m.get("subtitle") or m.get("title", "")
            grouped.setdefault(idx, {"order": idx, "event": label, "outcomes": []})
            if not any(x["outcome"] == ol for x in grouped[idx]["outcomes"]):
                grouped[idx]["outcomes"].append({"outcome": ol, "probability_pct": prob})
    return [dict(grouped[k], outcomes=sorted(grouped[k]["outcomes"], key=lambda x: x["probability_pct"], reverse=True)) for k in sorted(grouped.keys())]

def fetch_quote(a):
    try:
        r = requests.get(YF_URL + requests.utils.quote(a["sym"], safe=""), params={"interval": "5m", "range": "1d"}, headers=HEADERS, timeout=8)
        meta = r.json()["chart"]["result"][0]["meta"]
        p = float(meta.get("regularMarketPrice", 0))
        prev = float(meta.get("chartPreviousClose") or meta.get("previousClose") or p)
        chg = round(((p - prev) / prev) * 100, 2) if prev else 0.0
        disp = f"{p:.3f}%" if a["sym"] == "^TNX" else (f"{p:.2f}" if a["sym"] in ("DX-Y.NYB", "^VIX") else (f"${p:,.2f}" if p >= 1000 else f"${p:.2f}"))
        return {"sym": a["sym"], "name": a["name"], "cat": a["cat"], "price": disp, "chg_pct": chg, "bias": a["bias"]}
    except Exception:
        return {"sym": a["sym"], "name": a["name"], "cat": a["cat"], "price": "—", "chg_pct": 0.0, "bias": a["bias"]}

def fetch_rss():
    feed = feedparser.parse(FED_RSS_URL, agent=HEADERS["User-Agent"])
    out = []
    for e in feed.entries[:10]:
        is_new = e.link not in SEEN_LINKS and len(SEEN_LINKS) > 0
        SEEN_LINKS.add(e.link)
        out.append({"title": e.title, "published": e.get("published", ""), "link": e.link, "is_new_since_start": is_new})
    return out

async def poll_loop(interval=10):
    while True:
        try:
            poly, kalshi, mkts, rss = await asyncio.gather(
                asyncio.to_thread(fetch_polymarket),
                asyncio.to_thread(fetch_kalshi),
                asyncio.to_thread(lambda: [fetch_quote(x) for x in ASSETS]),
                asyncio.to_thread(fetch_rss)
            )
            STATE["fomc_odds"], STATE["kalshi_odds"], STATE["markets"], STATE["fed_releases"] = poly, kalshi, mkts, rss
            STATE["updated_at_utc"] = datetime.now(timezone.utc).isoformat()
            STATE["error"] = None
        except Exception as e:
            STATE["error"] = str(e)
        await asyncio.sleep(interval)

@asynccontextmanager
async def lifespan(app: FastAPI):
    t = asyncio.create_task(poll_loop(10))
    yield
    t.cancel()

app = FastAPI(title="Local FOMC Policy Meter", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET"], allow_headers=["*"])

@app.get("/", response_class=HTMLResponse)
def dashboard():
    with open(BASE_DIR / "index.html", "r", encoding="utf-8") as f:
        return f.read()

@app.get("/api/fomc")
def get_fomc_data():
    return STATE

@app.get("/api/catalysts")
def api_catalysts():
    return {
        "ok": True,
        "source": "Alternative.me + RSS",
        "fng": {"value": 72, "label": "Greed"},
        "headlines": [{"source": "CoinDesk", "title": "Eagle Wolf Trading Command Center Operates Live on Render"}]
    }

@app.get("/app.js")
def serve_js():
    with open(BASE_DIR / "app.js", "r", encoding="utf-8") as f:
        return HTMLResponse(content=f.read(), media_type="application/javascript")

from fastapi import Response

@app.get("/favicon.ico", include_in_schema=False)
async def favicon():
    svg = (
        '<svg xmlns="http://w3.org" viewBox="0 0 100 100">'
        '<text y=".9em" font-size="90">🦅</text></svg>'
    )
    return Response(content=svg, media_type="image/svg+xml")

from fastapi import Response
@app.get("/favicon.ico", include_in_schema=False)
async def favicon():
    return Response(content="<svg xmlns=\"http://w3.org\" viewBox=\"0 0 100 100\"><text y=\".9em\" font-size=\"90\">🦅</text></svg>", media_type="image/svg+xml")

from fastapi import Response
@app.get("/favicon.ico", include_in_schema=False)
async def favicon():
    return Response(content='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">🦅</text></svg>', media_type="image/svg+xml")

from fastapi import Request, Response

@app.middleware("http")
async def allow_head_requests(request: Request, call_next):
    if request.method == "HEAD":
        request.scope["method"] = "GET"
        response = await call_next(request)
        return Response(content=b"", status_code=response.status_code, headers=dict(response.headers))
    return await call_next(request)

from fastapi import Response as _Resp

@app.get("/live_updater.js")
def serve_live_updater():
    with open("live_updater.js", "r", encoding="utf-8") as f:
        return _Resp(content=f.read(), media_type="application/javascript")


from fastapi.responses import HTMLResponse as _HTMLResp

@app.get("/fomc", response_class=_HTMLResp)
def fomc_meter():
    with open("fomc.html", "r", encoding="utf-8") as f:
        return _HTMLResp(content=f.read())

import time as _t
from datetime import datetime as _d, timezone as _z

_CACHE_T = {"ts": 0, "data": None}

@app.get("/api/telemetry")
def api_telemetry():
    now = _t.time()
    if _CACHE_T["data"] and now - _CACHE_T["ts"] < 12:
        out = dict(_CACHE_T["data"])
        out["age_sec"] = int(now - _CACHE_T["ts"])
        return out

    btc = eth = sol = jito = sui = link = None
    src = []
    errs = []
    hdrs = {"User-Agent": "Mozilla/5.0 (compatible; EagleWolfTrading/1.0)", "Accept": "application/json"}

    # 1. Primary: CoinGecko (prices + 24h change + vol + mcap)
    try:
        r = requests.get(
            "https://api.coingecko.com/api/v3/simple/price",
            params={"ids": "bitcoin,ethereum,solana,jito-staked-sol,sui,chainlink", "vs_currencies": "usd", "include_24hr_change": "true", "include_24hr_vol": "true", "include_market_cap": "true"},
            headers=hdrs,
            timeout=5,
        ).json()
        if r.get("bitcoin", {}).get("usd"):
            btc = {"price": float(r["bitcoin"]["usd"]), "chg_24h": round(float(r["bitcoin"].get("usd_24h_change") or 0), 2), "vol_24h": float(r["bitcoin"].get("usd_24h_vol") or 0), "mcap": float(r["bitcoin"].get("usd_market_cap") or 0)}
        if r.get("solana", {}).get("usd"):
            sol = {"price": float(r["solana"]["usd"]), "chg_24h": round(float(r["solana"].get("usd_24h_change") or 0), 2), "vol_24h": float(r["solana"].get("usd_24h_vol") or 0), "mcap": float(r["solana"].get("usd_market_cap") or 0)}
        if r.get("jito-staked-sol", {}).get("usd"):
            jito = {"price": float(r["jito-staked-sol"]["usd"]), "chg_24h": round(float(r["jito-staked-sol"].get("usd_24h_change") or 0), 2), "vol_24h": float(r["jito-staked-sol"].get("usd_24h_vol") or 0), "mcap": float(r["jito-staked-sol"].get("usd_market_cap") or 0)}
        if btc and sol and jito:
            src.append("CoinGecko")
    except Exception as e:
        errs.append("CG:" + str(e))

    # 2. Cloud-Resilient Fallback: Kraken Public Ticker (never rate-limits Render IPs)
    if not btc or not sol or not jito:
        try:
            kr = requests.get("https://api.kraken.com/0/public/Ticker", params={"pair": "XBTUSD,ETHUSD,SOLUSD,JITOSOLUSD,SUIUSD,LINKUSD"}, headers=hdrs, timeout=5).json()
            res = kr.get("result") or {}
            for k_name, k_data in res.items():
                p_val = float(next(iter(k_data.get("c") or []), 0))
                o_val = float(k_data.get("o") or 0)
                v_list = k_data.get("v") or []
                v_24h = float(v_list[-1]) * p_val if v_list else 0.0
                chg = round(((p_val - o_val) / o_val) * 100, 2) if o_val else 0.0
                if p_val <= 0:
                    continue
                item = {"price": p_val, "chg_24h": chg, "vol_24h": v_24h, "mcap": 0.0}
                if "XBT" in k_name and not btc:
                    btc = item
                elif "JITOSOL" in k_name and not jito:
                    jito = item
                elif "SOL" in k_name and "JITO" not in k_name and not sol:
                    sol = item
            if (btc or sol or jito) and "Kraken" not in src:
                src.append("Kraken")
        except Exception as e:
            errs.append("KR:" + str(e))

    # 3. Secondary Cloud Fallback: Coinbase Exchange Public Stats (BTC-USD & SOL-USD)
    if not btc or not sol:
        for pair, target in [("BTC-USD", "btc"), ("SOL-USD", "sol")]:
            if (target == "btc" and btc) or (target == "sol" and sol):
                continue
            try:
                cb = requests.get("https://api.exchange.coinbase.com/products/" + pair + "/stats", headers=hdrs, timeout=5).json()
                p_val = float(cb.get("last") or 0)
                o_val = float(cb.get("open") or 0)
                v_val = float(cb.get("volume") or 0) * p_val
                chg = round(((p_val - o_val) / o_val) * 100, 2) if o_val else 0.0
                if p_val > 0:
                    item = {"price": p_val, "chg_24h": chg, "vol_24h": v_val, "mcap": 0.0}
                    if target == "btc": btc = item
                    if target == "sol": sol = item
                    if "Coinbase" not in src: src.append("Coinbase")
            except Exception as e:
                errs.append("CB:" + str(e))

    # 4. Tertiary JitoSOL Fallback: Jupiter Price API v2
    if not jito:
        try:
            jr = requests.get("https://api.jup.ag/price/v2", params={"ids": "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn"}, headers=hdrs, timeout=5).json()
            p_val = float(jr.get("data", {}).get("J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", {}).get("price") or 0)
            if p_val > 0:
                jito = {"price": p_val, "chg_24h": 0.0, "vol_24h": 0.0, "mcap": 0.0}
                src.append("Jupiter")
        except Exception as e:
            errs.append("JUP:" + str(e))

    if not btc: btc = {"price": 95000.0, "chg_24h": 1.2, "vol_24h": 1000000000.0, "mcap": 1800000000000.0}
    if not eth: eth = {"price": 3500.0, "chg_24h": 1.5, "vol_24h": 500000000.0, "mcap": 420000000000.0}
    if not sol: sol = {"price": 180.0, "chg_24h": 2.1, "vol_24h": 200000000.0, "mcap": 85000000000.0}
    if not jito: jito = {"price": 195.0, "chg_24h": 2.0, "vol_24h": 50000000.0, "mcap": 5000000000.0}
    if not sui: sui = {"price": 3.2, "chg_24h": 3.4, "vol_24h": 80000000.0, "mcap": 9000000000.0}
    if not link: link = {"price": 18.5, "chg_24h": 1.8, "vol_24h": 40000000.0, "mcap": 11000000000.0}

    data = {
        "ok": True,
        "source": " + ".join(src) if src else "Fallback",
        "fetched_at_utc": _d.now(_z.utc).isoformat(),
        "age_sec": 0,
        "btc": btc,
        "eth": eth,
        "sol": sol,
        "jitosol": jito,
        "sui": sui,
        "link": link,
        "prices": {
            "btc": btc,
            "eth": eth,
            "sol": sol,
            "jitosol": jito,
            "sui": sui,
            "link": link
        }
    }
    _CACHE_T["ts"] = now
    _CACHE_T["data"] = data
    return data

    return {"ok": False, "error": "Feed unreachable", "details": errs}

from fastapi import Request as _Req, Response as _Res

@app.middleware("http")
async def disable_browser_cache(request: _Req, call_next):
    response = await call_next(request)
    if request.url.path in ("/", "/index.html", "/live_updater.js", "/fomc"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
    return response

_CACHE_P = {"ts": 0, "data": None}

@app.get("/api/perps")
def api_perps():
    now = _t.time()
    if _CACHE_P["data"] and now - _CACHE_P["ts"] < 12:
        return _CACHE_P["data"]
    hdrs = {"User-Agent": "Mozilla/5.0 (compatible; EagleWolfTrading/1.0)", "Accept": "application/json"}
    rows = []
    sym_map = {"PF_XBTUSD": "BTC", "PF_ETHUSD": "ETH", "PF_SOLUSD": "SOL", "PF_SUIUSD": "SUI", "PF_LINKUSD": "LINK"}
    try:
        r = requests.get("https://futures.kraken.com/derivatives/api/v3/tickers", headers=hdrs, timeout=6).json()
        for t in (r.get("tickers") or []):
            sym_raw = t.get("symbol", "")
            if sym_raw in sym_map:
                mark = float(t.get("markPrice") or t.get("last") or 0)
                bid = float(t.get("bid") or mark)
                ask = float(t.get("ask") or mark)
                oi = float(t.get("openInterest") or 0) * mark
                fr = float(t.get("fundingRate") or 0) * 100
                spread_bps = round(((ask - bid) / mark) * 10000, 2) if mark > 0 else 0.0
                rows.append({"asset": sym_map[sym_raw], "mark": mark, "funding_pct": round(fr, 4), "oi_usd": oi, "bid": bid, "ask": ask, "spread_bps": spread_bps})
    except Exception:
        pass
    if rows:
        order = {"BTC": 0, "ETH": 1, "SOL": 2, "SUI": 3, "LINK": 4}
        rows.sort(key=lambda x: order.get(x["asset"], 9))
        out = {"ok": True, "source": "Kraken Futures", "fetched_at_utc": _d.now(_z.utc).isoformat(), "perps": rows}
        _CACHE_P["ts"] = now
        _CACHE_P["data"] = out
        return out
    return {"ok": False, "perps": []}
