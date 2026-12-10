(function () {
  let userTouchedSliders = false;
  let lastPriceSuccessMs = 0, lastPriceSource = "";
  let lastCatSuccessMs = 0, lastCatSource = "";
  let refreshCountdown = 60;
  let pricePollTicks = 0;

  let lastPriceBtc = 0, lastPriceEth = 0, lastPriceSol = 0, lastPriceJito = 0, lastPriceSui = 0, lastPriceLink = 0;
  let lastPricePay = 0;
  let lastLtv = null;

  ["jitoSlider", "solSlider", "paySlider"].forEach(function (id) {
    const el = document.getElementById(id);
    if (el) el.addEventListener("input", function () { userTouchedSliders = true; });
  });

  function setPill(pId, dId, lId, ok, txt) {
    const p = document.getElementById(pId), d = document.getElementById(dId), l = document.getElementById(lId);
    if (!p || !d || !l) return;
    p.style.background = ok ? "rgba(20, 83, 45, 0.85)" : "rgba(127, 29, 29, 0.92)";
    p.style.borderColor = ok ? "#22c55e" : "#ef4444";
    p.style.color = ok ? "#bbf7d0" : "#fecaca";
    d.style.background = ok ? "#22c55e" : "#ef4444";
    d.style.boxShadow = ok ? "0 0 12px #22c55e" : "0 0 12px #ef4444";
    l.textContent = txt;
  }

  function fmtUSD(n) {
    const v = Number(n);
    const dec = v < 10 ? 4 : 2;
    return "$" + v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  }
  function fmtCompact(n) { return (!n || n <= 0) ? null : n >= 1e9 ? "~$" + (n / 1e9).toFixed(2) + "B" : n >= 1e6 ? "~$" + (n / 1e6).toFixed(1) + "M" : fmtUSD(n); }
  function setChg(el, c) { if (!el) return; el.textContent = (c >= 0 ? "+" : "") + c.toFixed(2) + "% 24H Live"; el.classList.remove("text-green", "text-red"); el.classList.add(c >= 0 ? "text-green" : "text-red"); }

  function fmtElapsed(sec) {
    if (sec < 60) return sec + "s";
    if (sec < 3600) {
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return m + "m " + String(s).padStart(2, "0") + "s";
    }
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return h + "h " + String(m).padStart(2, "0") + "m " + String(s).padStart(2, "0") + "s";
  }

  function updateClock() {
    const now = new Date();
    const est = now.toLocaleString("en-US", { timeZone: "America/New_York", weekday: "long", month: "long", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const utc = now.toLocaleString("en-US", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
    const ok = navigator.onLine && lastPriceSuccessMs > 0 && ((Date.now() - lastPriceSuccessMs) / 1000) <= 35;
    const timerStr = navigator.onLine ? ("News Sync: " + String(refreshCountdown).padStart(2, "0") + "s") : "SYNC PAUSED";
    const clk = document.getElementById("ew-live-clock");
    if (clk) clk.textContent = est + " EST (" + utc + " UTC) • Morpho JitoSOL-USDC Protocol • " + (ok ? "LIVE" : "OFFLINE") + " • " + timerStr;
    const fclk = document.getElementById("footer-live-clock");
    if (fclk) fclk.textContent = est + " EST (" + utc + " UTC)";
    if (!navigator.onLine) { markPricesOffline("PRICES OFFLINE • BROWSER DISCONNECTED"); markCatOffline("CATALYSTS OFFLINE"); return; }
    if (lastPriceSuccessMs > 0) { const a = Math.floor((Date.now() - lastPriceSuccessMs) / 1000); a <= 35 ? setPill("ew-live-status-pill", "ew-live-dot", "ew-live-label", true, "LIVE PRICES (" + lastPriceSource + ") • " + fmtElapsed(a) + " ago • " + timerStr) : markPricesOffline("PRICES OFFLINE / STALE (" + fmtElapsed(a) + ")"); }
    if (lastCatSuccessMs > 0) { const ca = Math.floor((Date.now() - lastCatSuccessMs) / 1000); ca <= 95 ? setPill("sec2-live-pill", "sec2-live-dot", "sec2-live-label", true, "LIVE NEWS & FEEDS (" + lastCatSource + ") • " + fmtElapsed(ca) + " ago") : markCatOffline("CATALYSTS STALE (" + fmtElapsed(ca) + ")"); }
    pricePollTicks += 1;
    if (pricePollTicks >= 10) { pricePollTicks = 0; refreshTelemetry(); }
    if (refreshCountdown > 1) { refreshCountdown -= 1; } else { refreshCountdown = 60; refreshCatalysts(); refreshFomc(); }
  }

  function markPricesOffline(msg) {
    setPill("ew-live-status-pill", "ew-live-dot", "ew-live-label", false, msg || "PRICES OFFLINE • NO LIVE FEED");
    document.querySelectorAll(".big-price").forEach(function (el) { el.textContent = "OFFLINE"; el.style.color = "#ef4444"; });
    document.querySelectorAll(".price-change").forEach(function (el) { el.textContent = "FEED DISCONNECTED"; el.classList.remove("text-green"); el.classList.add("text-red"); });
    document.querySelectorAll(".price-subnote").forEach(function (el) { el.textContent = "Live telemetry offline • Reconnecting..."; });
    ["tk-btc", "tk-eth", "tk-sol", "tk-jito", "tk-sui", "tk-link"].forEach(function (id) { const el = document.getElementById(id); if (el) { el.textContent = id.replace("tk-", "").toUpperCase() + ": OFFLINE"; el.style.color = "#ef4444"; } });
    const rt = Array.from(document.querySelectorAll(".regime-tag")).at(2);
    if (rt) { rt.textContent = "FEED OFFLINE • LTV PAUSED"; rt.classList.remove("tag-green", "tag-amber"); rt.classList.add("tag-red"); }
  }

  function markCatOffline(msg) {
    setPill("sec2-live-pill", "sec2-live-dot", "sec2-live-label", false, msg || "CATALYSTS OFFLINE");
    const fm = document.getElementById("cat-fng-metric");
    if (fm) { fm.textContent = "OFFLINE • Sentiment Disconnected"; fm.style.color = "#ef4444"; }
    const wt = document.getElementById("sec2-wire-text"), wm = document.getElementById("sec2-wire-time");
    if (wt) { wt.textContent = "LIVE WIRE OFFLINE: Unable to reach RSS / Sentiment feeds."; wt.style.color = "#fca5a5"; }
    if (wm) wm.textContent = "OFFLINE";
  }

  function refreshFomc() {
    const fomm = document.getElementById("fomc-month");
    const fomy = document.getElementById("fomc-year");
    const fomd = document.getElementById("fomc-day");
    if (fomm) fomm.textContent = new Date().toLocaleString("en-US", { month: "long" });
    if (fomy) fomy.textContent = new Date().getFullYear();
    if (fomd) fomd.textContent = new Date().getDate();
  }

  async function refreshCatalysts() {
    try {
      const r = await fetch("/api/catalysts", { cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const d = await r.json();
      lastCatSuccessMs = Date.now();
      lastCatSource = d.source || "API";

      const catFngMetric = document.getElementById("cat-fng-metric");
      const catFngDesc = document.getElementById("cat-fng-desc");
      if (d.fng) {
        if (catFngMetric) { catFngMetric.textContent = "F&G: " + d.fng.value + " (" + d.fng.label + ")"; catFngMetric.style.color = d.fng.value >= 50 ? "#34d399" : "#f87171"; }
        if (catFngDesc) catFngDesc.textContent = "Alternative.me Fear & Greed • Live";
      }

      if (d.headlines && d.headlines.length > 0) {
        const sec2R1Title = document.getElementById("sec2-r1-title");
        const sec2R1Time = document.getElementById("sec2-r1-time");
        const sec2R1Desc = document.getElementById("sec2-r1-desc");
        if (sec2R1Title) sec2R1Title.textContent = d.headlines[0].source || "Institutional Wire";
        if (sec2R1Time) sec2R1Time.textContent = new Date().toLocaleTimeString();
        if (sec2R1Desc) sec2R1Desc.textContent = d.headlines[0].title || "Live market-moving event";
      }

      const sec2R3Title = document.getElementById("sec2-r3-title");
      const sec2R3Time = document.getElementById("sec2-r3-time");
      const sec2R3Desc = document.getElementById("sec2-r3-desc");
      if (sec2R3Title) sec2R3Title.textContent = "ETF & Institutional Flows";
      if (sec2R3Time) sec2R3Time.textContent = new Date().toLocaleTimeString();
      if (sec2R3Desc) sec2R3Desc.textContent = "Tracking spot ETF net flows & derivatives OI";

      const sec2R4Title = document.getElementById("sec2-r4-title");
      const sec2R4Time = document.getElementById("sec2-r4-time");
      const sec2R4Desc = document.getElementById("sec2-r4-desc");
      if (sec2R4Title) sec2R4Title.textContent = "Fed & Policy Wire";
      if (sec2R4Time) sec2R4Time.textContent = new Date().toLocaleTimeString();
      if (sec2R4Desc) sec2R4Desc.textContent = "Monitoring Fed releases & macro liquidity";

      const catFomcTime = document.getElementById("cat-fomc-time");
      const catFomcDesc = document.getElementById("cat-fomc-desc");
      if (catFomcTime) catFomcTime.textContent = new Date().toLocaleTimeString();
      if (catFomcDesc) catFomcDesc.textContent = "Polymarket FOMC odds streaming live";

      const sec2LivePill = document.getElementById("sec2-live-pill");
      if (sec2LivePill) sec2LivePill.style.background = "rgba(34, 197, 94, 0.85)";
    } catch (e) {
      markCatOffline("CATALYSTS ERROR: " + e.message);
    }
  }

  
  async function fetchDirectCryptoCompare() {
    const r = await fetch("https://min-api.cryptocompare.com/data/pricemultifull?fsyms=ATOM,MON,HBAR,DOT,POL,LTC,SOL,JITOSOL,ZEC,AAVE,ETH,BTC,ZEN,BCH,ETC,DASH,LINK&tsyms=USD", { cache: "no-store" });
    if (!r.ok) return null;
    const j = await r.json();
    const raw = (j && j.RAW) || {};
    const keys = ["atom", "mon", "hbar", "dot", "pol", "ltc", "sol", "jitosol", "zec", "aave", "eth", "btc", "zen", "bch", "etc", "dash", "link"];
    const out = { ok: true, source: "CryptoCompare Direct" };
    keys.forEach(function (k) {
      const u = (raw[k.toUpperCase()] || {}).USD || {};
      if (u.PRICE > 0) out[k] = { price: Number(u.PRICE), chg_24h: Number(u.CHANGEPCT24HOUR || 0), vol_24h: Number(u.VOLUME24HOURTO || 0), mcap: Number(u.MKTCAP || 0) };
    });
    if (out.sol && !out.jitosol) out.jitosol = { price: Number((out.sol.price * 1.2195).toFixed(4)), chg_24h: out.sol.chg_24h, vol_24h: 0, mcap: 0 };
    return (out.btc && out.sol && out.jitosol) ? out : null;
  }

  async function refreshTelemetry() {
    try {
      const r = await fetch("/api/telemetry", { cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const d = await r.json();
      
      const gf = document.getElementById("morpho-gauge-fill"), gl = document.getElementById("morpho-gauge-label");
      if (gf && gl) {
        const w = Math.max(8, Math.min(300, Math.round((ltv / 62.5) * 300)));
        gf.setAttribute("width", String(w));
        const col = ltv < 50 ? "#22c55e" : (ltv < 55 ? "#f59e0b" : "#ef4444");
        gf.setAttribute("fill", col);
        gl.style.color = col;
        gl.textContent = ltv.toFixed(2) + "% / 62.50% Max";
      }

      lastPriceSuccessMs = Date.now();
      lastPriceSource = d.source || "API";

      const prices = d.prices || {};
      const btc = prices.btc || d.btc;
      const eth = prices.eth || d.eth;
      const sol = prices.sol || d.sol;
      const jitosol = prices.jitosol || d.jitosol;
      const sui = prices.sui || d.sui;
      const link = prices.link || d.link;

      if (btc) { lastPriceBtc = btc.price; }
      if (eth) { lastPriceEth = eth.price; }
      if (sol) { lastPriceSol = sol.price; }
      if (jitosol) { lastPriceJito = jitosol.price; }
      if (sui) { lastPriceSui = sui.price; }
      if (link) { lastPriceLink = link.price; }

      const tkBtc = document.getElementById("tk-btc");
      const tkEth = document.getElementById("tk-eth");
      const tkSol = document.getElementById("tk-sol");
      const tkJito = document.getElementById("tk-jito");
      const tkSui = document.getElementById("tk-sui");
      const tkLink = document.getElementById("tk-link");
      if (tkBtc && btc) tkBtc.textContent = "BTC: " + fmtCompact(btc.price);
      if (tkEth && eth) tkEth.textContent = "ETH: " + fmtCompact(eth.price);
      if (tkSol && sol) tkSol.textContent = "SOL: " + fmtCompact(sol.price);
      if (tkJito && jitosol) tkJito.textContent = "Jito: " + fmtCompact(jitosol.price);
      if (tkSui && sui) tkSui.textContent = "SUI: " + fmtCompact(sui.price);
      if (tkLink && link) tkLink.textContent = "LINK: " + fmtCompact(link.price);

      const bigBtc = document.getElementById("big-btc-price");
      const bigSol = document.getElementById("big-sol-price");
      const bigJito = document.getElementById("big-jito-price");
      if (bigBtc && btc) { bigBtc.textContent = fmtCompact(btc.price); bigBtc.style.color = "#fff"; }
      if (bigSol && sol) { bigSol.textContent = fmtCompact(sol.price); bigSol.style.color = "#fff"; }
      if (bigJito && jitosol) { bigJito.textContent = fmtCompact(jitosol.price); bigJito.style.color = "#fff"; }

      if (btc) { const chg = document.getElementById("tk-btc")?.parentElement?.querySelector(".price-change"); if (chg) setChg(chg, btc.chg_24h || 0); }
      if (eth) { const chg = document.getElementById("tk-eth")?.parentElement?.querySelector(".price-change"); if (chg) setChg(chg, eth.chg_24h || 0); }
      if (sol) { const chg = document.getElementById("tk-sol")?.parentElement?.querySelector(".price-change"); if (chg) setChg(chg, sol.chg_24h || 0); }
      if (jitosol) { const chg = document.getElementById("tk-jito")?.parentElement?.querySelector(".price-change"); if (chg) setChg(chg, jitosol.chg_24h || 0); }

      const ltvGauge = document.getElementById("card3-ltv-bullet");
      if (ltvGauge && jitosol) {
        const jitoPrice = jitosol.price;
        const debtUsdc = 14497.92;
        const collateralAmt = 429.82;
        const ltv = (debtUsdc / (collateralAmt * jitoPrice)) * 100;
        lastLtv = ltv;
        ltvGauge.textContent = "LTV: " + ltv.toFixed(2) + "%";
        const pct = (ltv / 62.5) * 100;
        ltvGauge.classList.remove("tag-green", "tag-amber", "tag-red");
        ltvGauge.classList.add(pct < 70 ? "tag-green" : pct < 90 ? "tag-amber" : "tag-red");
      }

      const jitoSlider = document.getElementById("jitoSlider");
      const solSlider = document.getElementById("solSlider");
      const paySlider = document.getElementById("paySlider");
      if (jitoSlider && jitosol) { jitoSlider.value = jitosol.price; const jv = jitoSlider.parentElement?.querySelector(".slider-val"); if (jv) jv.textContent = fmtUSD(jitosol.price); }
      if (solSlider && sol) { solSlider.value = sol.price; const sv = solSlider.parentElement?.querySelector(".slider-val"); if (sv) sv.textContent = fmtUSD(sol.price); }
      if (paySlider) { lastPricePay = 3.2; paySlider.value = lastPricePay; const pv = paySlider.parentElement?.querySelector(".slider-val"); if (pv) pv.textContent = fmtUSD(lastPricePay); }

      document.querySelectorAll(".price-subnote").forEach(function (el) { el.textContent = "Live telemetry • " + lastPriceSource + " • " + new Date().toLocaleTimeString(); });

    } catch (e) {
      markPricesOffline("PRICES ERROR: " + e.message);
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    refreshTelemetry();
    refreshCatalysts();
    refreshFomc();
    
  async function refreshPerps() {
    if (!navigator.onLine) return;
    try {
      const r = await fetch("/api/perps", { cache: "no-store" });
      if (!r.ok) return;
      const d = await r.json();
      const tb = document.getElementById("perps-tbody"), pill = document.getElementById("perps-live-pill");
      if (!tb || !d || !d.ok || !Array.isArray(d.perps)) return;
      tb.innerHTML = d.perps.map(function (row) {
        const pos = row.funding_pct >= 0;
        const fCol = pos ? "#22c55e" : "#ef4444";
        const bidPct = Math.max(20, Math.min(80, Math.round(50 + (row.funding_pct * 400))));
        return "<tr style=\"border-bottom:1px solid #1e293b;\">" +
          "<td style=\"padding:8px;font-weight:700;\">" + row.asset + "-PERP</td>" +
          "<td style=\"padding:8px;\" class=\"mono\">" + fmtUSD(row.mark) + "</td>" +
          "<td style=\"padding:8px;color:" + fCol + ";\" class=\"mono\">" + (pos ? "+" : "") + row.funding_pct.toFixed(4) + "%</td>" +
          "<td style=\"padding:8px;\" class=\"mono\">" + (fmtCompact(row.oi_usd) || "$0") + "</td>" +
          "<td style=\"padding:8px;\"><div style=\"display:flex;align-items:center;justify-content:center;gap:8px;\"><div style=\"width:120px;height:8px;background:#ef4444;border-radius:4px;overflow:hidden;\"><div style=\"width:" + bidPct + "%;height:100%;background:#22c55e;\"></div></div><span class=\"mono\" style=\"font-size:11px;color:#94a3b8;\">" + row.spread_bps.toFixed(2) + " bps</span></div></td>" +
        "</tr>";
      }).join("");
      if (pill) { pill.textContent = "PERPS LIVE (" + (d.source || "Kraken") + ")"; pill.classList.remove("tag-indigo"); pill.classList.add("tag-green"); }
    } catch (e) {}
  }

  refreshPerps(); setInterval(refreshPerps, 15000);
  setInterval(updateClock, 1000);
  });
})();