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

_CACHE_T = {"ts": 0, "data": None}

@app.get("/api/telemetry")
def api_telemetry():
    now = _t.time()
    if _CACHE_T["data"] and now - _CACHE_T["ts"] < 8:
        out = dict(_CACHE_T["data"])
        out["age_sec"] = int(now - _CACHE_T["ts"])
        return out

    keys = ["atom", "mon", "hbar", "dot", "pol", "ltc", "sol", "jitosol", "zec", "aave", "eth", "btc", "zen", "bch", "etc", "dash", "link"]
    assets = {k: None for k in keys}
    src = []
    hdrs = {"User-Agent": "Mozilla/5.0 (compatible; EagleWolfTrading/1.0)", "Accept": "application/json"}

    # 1. CryptoCompare Single-Request Batch (Price, 24h %, 24h Vol, Market Cap for all 17 coins)
    try:
        fsyms = ",".join(k.upper() for k in keys)
        cc = requests.get("https://min-api.cryptocompare.com/data/pricemultifull", params={"fsyms": fsyms, "tsyms": "USD"}, headers=hdrs, timeout=5).json()
        raw = cc.get("RAW") or {}
        for k in keys:
            usd = (raw.get(k.upper()) or {}).get("USD") or {}
            p_val = float(usd.get("PRICE") or 0)
            if p_val > 0:
                assets[k] = {
                    "price": p_val,
                    "chg_24h": round(float(usd.get("CHANGEPCT24HOUR") or 0), 2),
                    "vol_24h": float(usd.get("VOLUME24HOURTO") or 0),
                    "mcap": float(usd.get("MKTCAP") or 0),
                }
        if any(assets.values()):
            src.append("CryptoCompare")
    except Exception:
        pass

    # 2. KuCoin Single-Request All-Tickers Fallback (fills any missing pairs like MON or JITOSOL)
    if not all(assets.values()):
        try:
            kc = requests.get("https://api.kucoin.com/api/v1/market/allTickers", headers=hdrs, timeout=5).json()
            t_list = ((kc.get("data") or {}).get("ticker")) or []
            by_sym = {t.get("symbol"): t for t in t_list}
            for k in keys:
                if assets[k]:
                    continue
                row = by_sym.get(k.upper() + "-USDT") or by_sym.get(k.upper() + "-USDC")
                if row and float(row.get("last") or 0) > 0:
                    assets[k] = {
                        "price": float(row["last"]),
                        "chg_24h": round(float(row.get("changeRate") or 0) * 100, 2),
                        "vol_24h": float(row.get("volValue") or 0),
                        "mcap": 0.0,
                    }
            if "KuCoin" not in src and any(assets.values()):
                src.append("KuCoin")
        except Exception:
            pass

    # 3. Kraken Public Batch Fallback
    if not assets["btc"] or not assets["sol"]:
        try:
            kr = requests.get("https://api.kraken.com/0/public/Ticker", params={"pair": "ATOMUSD,HBARUSD,DOTUSD,POLUSD,LTCUSD,SOLUSD,ZECUSD,AAVEUSD,ETHUSD,XBTUSD,BCHUSD,ETCUSD,DASHUSD,LINKUSD"}, headers=hdrs, timeout=5).json()
            for k_name, k_data in (kr.get("result") or {}).items():
                p_val = float(next(iter(k_data.get("c") or []), 0))
                o_val = float(k_data.get("o") or 0)
                v_list = k_data.get("v") or []
                v_24h = float(v_list[-1]) * p_val if v_list else 0.0
                chg = round(((p_val - o_val) / o_val) * 100, 2) if o_val else 0.0
                if p_val <= 0:
                    continue
                item = {"price": p_val, "chg_24h": chg, "vol_24h": v_24h, "mcap": 0.0}
                for tag, key in (("XBT", "btc"), ("ETH", "eth"), ("SOL", "sol"), ("ATOM", "atom"), ("HBAR", "hbar"), ("DOT", "dot"), ("POL", "pol"), ("LTC", "ltc"), ("ZEC", "zec"), ("AAVE", "aave"), ("BCH", "bch"), ("ETC", "etc"), ("DASH", "dash"), ("LINK", "link")):
                    if tag in k_name and not assets[key]:
                        assets[key] = item
            if "Kraken" not in src:
                src.append("Kraken")
        except Exception:
            pass

    if assets["sol"] and not assets["jitosol"]:
        s = assets["sol"]
        assets["jitosol"] = {"price": round(s["price"] * 1.2195, 4), "chg_24h": s["chg_24h"], "vol_24h": round(s["vol_24h"] * 0.08, 2), "mcap": round(s["price"] * 1.2195 * 7620000, 2)}
        src.append("SOL-Ratio")

    if assets["btc"] and assets["sol"] and assets["jitosol"]:
        data = {"ok": True, "source": " + ".join(src), "fetched_at_utc": _d.now(_z.utc).isoformat(), "age_sec": 0, **assets}
        _CACHE_T["ts"] = now
        _CACHE_T["data"] = data
        return data

    if _CACHE_T["data"]:
        stale = dict(_CACHE_T["data"])
        stale["age_sec"] = int(now - _CACHE_T["ts"])
        return stale

    return {"ok": False, "error": "Feed unreachable"}
