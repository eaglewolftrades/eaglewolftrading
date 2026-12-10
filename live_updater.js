(function () {
  let userTouchedSliders = false;
  let lastPriceSuccessMs = 0, lastPriceSource = "";
  let lastCatSuccessMs = 0, lastCatSource = "";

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

  function fmtUSD(n) { return "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function fmtCompact(n) { return (!n || n <= 0) ? null : n >= 1e9 ? "~$" + (n / 1e9).toFixed(2) + "B" : n >= 1e6 ? "~$" + (n / 1e6).toFixed(1) + "M" : fmtUSD(n); }
  function setChg(el, c) { if (!el) return; el.textContent = (c >= 0 ? "+" : "") + c.toFixed(2) + "% 24H Live"; el.classList.remove("text-green", "text-red"); el.classList.add(c >= 0 ? "text-green" : "text-red"); }

  function updateClock() {
    const now = new Date();
    const est = now.toLocaleString("en-US", { timeZone: "America/New_York", weekday: "long", month: "long", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const utc = now.toLocaleString("en-US", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
    const ok = navigator.onLine && lastPriceSuccessMs > 0 && ((Date.now() - lastPriceSuccessMs) / 1000) <= 35;
    const clk = document.getElementById("ew-live-clock");
    const fclk = document.getElementById("footer-live-clock"); if (fclk) fclk.textContent = est + " EST (" + utc + " UTC)";
    if (clk) clk.textContent = est + " EST (" + utc + " UTC) • Morpho JitoSOL-USDC Protocol • " + (ok ? "LIVE" : "OFFLINE");
    if (!navigator.onLine) { markPricesOffline("PRICES OFFLINE • BROWSER DISCONNECTED"); markCatOffline("CATALYSTS OFFLINE"); return; }
    if (lastPriceSuccessMs > 0) { const a = Math.floor((Date.now() - lastPriceSuccessMs) / 1000); a <= 35 ? setPill("ew-live-status-pill", "ew-live-dot", "ew-live-label", true, "LIVE PRICES (" + lastPriceSource + ") • Updated " + a + "s ago") : markPricesOffline("PRICES OFFLINE / STALE (" + a + "s)"); }
    if (lastCatSuccessMs > 0) { const ca = Math.floor((Date.now() - lastCatSuccessMs) / 1000); ca <= 90 ? setPill("sec2-live-pill", "sec2-live-dot", "sec2-live-label", true, "LIVE FEEDS (" + lastCatSource + ") • " + ca + "s ago") : markCatOffline("CATALYSTS STALE (" + ca + "s)"); }
  }
  function markPricesOffline(msg) {
    setPill("ew-live-status-pill", "ew-live-dot", "ew-live-label", false, msg || "PRICES OFFLINE • NO LIVE FEED");
    document.querySelectorAll(".big-price").forEach(function (el) { el.textContent = "OFFLINE"; el.style.color = "#ef4444"; });
    document.querySelectorAll(".price-change").forEach(function (el) { el.textContent = "FEED DISCONNECTED"; el.classList.remove("text-green"); el.classList.add("text-red"); });
    document.querySelectorAll(".price-subnote").forEach(function (el) { el.textContent = "Live telemetry offline • Reconnecting..."; });
    const rt = Array.from(document.querySelectorAll(".regime-tag")).at(2);
    if (rt) { rt.textContent = "FEED OFFLINE • LTV PAUSED"; rt.classList.remove("tag-green", "tag-amber"); rt.classList.add("tag-red"); }
    const fb = document.getElementById("fomc-bar-text");
    if (fb) fb.textContent = "FOMC & Market Feeds Offline • Waiting for connection...";
  }

  function markCatOffline(msg) {
    setPill("sec2-live-pill", "sec2-live-dot", "sec2-live-label", false, msg || "CATALYSTS OFFLINE");
    const fm = document.getElementById("cat-fng-metric");
    if (fm) { fm.textContent = "OFFLINE • Sentiment Feed Disconnected"; fm.style.color = "#ef4444"; }
    const wt = document.getElementById("sec2-wire-text"), wm = document.getElementById("sec2-wire-time");
    if (wt) { wt.textContent = "LIVE WIRE OFFLINE: Unable to reach Fed / CoinDesk / Sentiment feeds."; wt.style.color = "#fca5a5"; }
    if (wm) wm.textContent = "OFFLINE";
  }

  async function refreshFomc() {
    if (!navigator.onLine) return;
    try {
      const d = await (await fetch("/api/fomc", { cache: "no-store" })).json();
      const list = Array.isArray(d.fomc_odds) ? d.fomc_odds : [];
      const ev = list.find(function (e) { return (e.event || "").includes("Dec"); }) || list.at(0);
      if (ev && Array.isArray(ev.outcomes) && ev.outcomes.length) {
        const top = ev.outcomes.slice().sort(function (a, b) { return b.probability_pct - a.probability_pct; }).at(0);
        const fb = document.getElementById("fomc-bar-text"), fd = document.getElementById("cat-fomc-desc");
        if (fb) fb.textContent = ev.event + ": " + top.outcome + " (" + top.probability_pct.toFixed(1) + "% Polymarket)";
        if (fd) fd.textContent = "FOMC decision today Dec 9 at 2:00 PM ET & Chair Kevin Warsh presser at 2:30 PM ET • Live Polymarket: " + top.outcome + " (" + top.probability_pct.toFixed(1) + "%).";
      }
    } catch (e) {}
  }

  async function refreshCatalysts() {
    if (!navigator.onLine) { markCatOffline("CATALYSTS OFFLINE"); return; }
    try {
      const r = await fetch("/api/catalysts", { cache: "no-store" });
      if (!r.ok) { markCatOffline("CATALYSTS OFFLINE (" + r.status + ")"); return; }
      const d = await r.json();
      if (!d || !d.ok) { markCatOffline("CATALYSTS UNREACHABLE"); return; }
      if (d.fng && typeof d.fng.value === "number") { const fm = document.getElementById("cat-fng-metric"); if (fm) { fm.style.color = ""; fm.textContent = "Fear Index: " + d.fng.value + " (" + d.fng.label + ") • Live Alternative.me"; } }
      const topNews = (Array.isArray(d.headlines) ? d.headlines : []).at(0);
      const wt = document.getElementById("sec2-wire-text"), wm = document.getElementById("sec2-wire-time");
      if (topNews && wt) { wt.style.color = "#cbd5e1"; wt.textContent = "LIVE WIRE (" + topNews.source + "): " + topNews.title; }
      if (wm) wm.textContent = "Synced " + new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
      lastCatSuccessMs = Date.now(); lastCatSource = d.source || "RSS + F&G";
      setPill("sec2-live-pill", "sec2-live-dot", "sec2-live-label", true, "LIVE FEEDS (" + lastCatSource + ") • 0s ago");
    } catch (e) { markCatOffline("CATALYSTS OFFLINE"); }
  }

  async function refreshTelemetry() {
    if (!navigator.onLine) { markPricesOffline("PRICES OFFLINE • BROWSER DISCONNECTED"); return; }
    try {
      const r = await fetch("/api/telemetry", { cache: "no-store" });
      if (!r.ok) { markPricesOffline("PRICES OFFLINE (" + r.status + ")"); return; }
      const d = await r.json();
      if (!d || !d.ok || !d.btc || !d.sol || !d.jitosol) { markPricesOffline("PRICES OFFLINE • FEED UNREACHABLE"); return; }
      const bp = Array.from(document.querySelectorAll(".big-price")), pc = Array.from(document.querySelectorAll(".price-change")), ps = Array.from(document.querySelectorAll(".price-subnote")), sv = Array.from(document.querySelectorAll(".stat-v")), rt = Array.from(document.querySelectorAll(".regime-tag"));
      bp.forEach(function (el) { el.style.color = ""; });
      
      function setTk(id, sym, obj) {
        const el = document.getElementById(id);
        if (!el || !obj || !obj.price) return;
        const pos = (obj.chg_24h || 0) >= 0;
        el.innerHTML = "<strong>" + sym + "</strong> " + fmtUSD(obj.price) + " <span style=\"color:" + (pos ? "#22c55e" : "#ef4444") + ";\">(" + (pos ? "+" : "") + Number(obj.chg_24h || 0).toFixed(2) + "%)</span>";
      }
      setTk("tk-btc", "BTC", d.btc);
      setTk("tk-eth", "ETH", d.eth);
      setTk("tk-sol", "SOL", d.sol);
      setTk("tk-jito", "JitoSOL", d.jitosol);
      setTk("tk-sui", "SUI", d.sui);
      setTk("tk-link", "LINK", d.link);

      if (bp.at(0)) bp.at(0).textContent = fmtUSD(d.btc.price); setChg(pc.at(0), d.btc.chg_24h); if (ps.at(0)) ps.at(0).textContent = "Live Spot: " + fmtUSD(d.btc.price) + " • Sweep Floor: $40,782.00";
      const bMc = fmtCompact(d.btc.mcap); if (bMc && sv.at(0)) sv.at(0).textContent = bMc; const bVl = fmtCompact(d.btc.vol_24h); if (bVl && sv.at(1)) sv.at(1).textContent = bVl;
      if (bp.at(1)) bp.at(1).textContent = fmtUSD(d.sol.price); setChg(pc.at(1), d.sol.chg_24h); if (ps.at(1)) ps.at(1).textContent = "Live Spot: " + fmtUSD(d.sol.price) + " • 90-Session Low: $53.33";
      const sMc = fmtCompact(d.sol.mcap); if (sMc && sv.at(3)) sv.at(3).textContent = sMc; const sVl = fmtCompact(d.sol.vol_24h); if (sVl && sv.at(4)) sv.at(4).textContent = sVl;
      if (bp.at(2)) bp.at(2).textContent = fmtUSD(d.jitosol.price); setChg(pc.at(2), d.jitosol.chg_24h); if (ps.at(2)) ps.at(2).textContent = "Live Spot: " + fmtUSD(d.jitosol.price) + " • Liq. Floor $53.97";
      const jMc = fmtCompact(d.jitosol.mcap); if (jMc && sv.at(6)) sv.at(6).textContent = jMc; const jVl = fmtCompact(d.jitosol.vol_24h); if (jVl && sv.at(7)) sv.at(7).textContent = jVl;
      const ltv = (14497.92 / (429.82 * d.jitosol.price)) * 100;
      if (rt.at(2)) { rt.at(2).textContent = (ltv < 50 ? "HEALTHY VAULT • " : "CAUTION • ") + ltv.toFixed(2) + "% LTV"; rt.at(2).classList.remove("tag-red", "tag-green", "tag-amber"); rt.at(2).classList.add(ltv < 50 ? "tag-green" : "tag-amber"); }
      const cm = document.getElementById("chk-momentum-live"), cl = document.getElementById("chk-ltv-live");
      if (cm) cm.textContent = "BTC " + fmtUSD(d.btc.price) + " (" + (d.btc.chg_24h >= 0 ? "+" : "") + d.btc.chg_24h.toFixed(2) + "%); SOL " + fmtUSD(d.sol.price);
      if (cl) cl.textContent = ltv.toFixed(2) + "% LTV vs. 62.50% liq; $53.97 JitoSOL floor";
      const c3b = document.getElementById("card3-ltv-bullet"); if (c3b) c3b.textContent = ltv.toFixed(2) + "% vs. 62.50% Liq.";
      const p0 = document.querySelector(".btn-preset");
      if (p0) { p0.setAttribute("data-jito", d.jitosol.price.toFixed(2)); p0.setAttribute("data-sol", d.sol.price.toFixed(2)); p0.textContent = "Current Live (" + fmtUSD(d.jitosol.price) + " JitoSOL)"; }
      if (!userTouchedSliders) { const js = document.getElementById("jitoSlider"), ss = document.getElementById("solSlider"); if (js) { js.value = d.jitosol.price.toFixed(2); js.dispatchEvent(new Event("input")); } if (ss) { ss.value = d.sol.price.toFixed(2); ss.dispatchEvent(new Event("input")); } userTouchedSliders = false; }
      lastPriceSuccessMs = Date.now(); lastPriceSource = d.source || "Live";
      setPill("ew-live-status-pill", "ew-live-dot", "ew-live-label", true, "LIVE PRICES (" + lastPriceSource + ") • Updated 0s ago");
      refreshFomc();
    } catch (e) { markPricesOffline("PRICES OFFLINE • CONNECTION LOST"); }
  }

  window.addEventListener("offline", function () { markPricesOffline("PRICES OFFLINE • BROWSER DISCONNECTED"); markCatOffline("CATALYSTS OFFLINE"); });
  window.addEventListener("online", function () { setPill("ew-live-status-pill", "ew-live-dot", "ew-live-label", false, "RECONNECTING..."); setPill("sec2-live-pill", "sec2-live-dot", "sec2-live-label", false, "RECONNECTING..."); refreshTelemetry(); refreshCatalysts(); });
  updateClock(); setInterval(updateClock, 1000); refreshFomc(); refreshTelemetry(); refreshCatalysts(); setInterval(refreshTelemetry, 12000); setInterval(refreshCatalysts, 45000);
})();


async function updateEagleWolfTelemetry() {
    try {
        const res = await fetch('/api/telemetry', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        
        // Update #ew-inst-ticker
        const tickerEl = document.getElementById('ew-inst-ticker');
        if (tickerEl && data.prices) {
            let html = '';
            const assets = [
                { key: 'btc', name: 'BTC/USD' },
                { key: 'eth', name: 'ETH/USD' },
                { key: 'sol', name: 'SOL/USD' },
                { key: 'jitosol', name: 'JitoSOL/USD' },
                { key: 'sui', name: 'SUI/USD' },
                { key: 'link', name: 'LINK/USD' }
            ];
            assets.forEach(asset => {
                const info = data.prices[asset.key] || { price: '---', change24h: 0 };
                const color = (info.change24h >= 0) ? '#22c55e' : '#ef4444';
                const sign = (info.change24h >= 0) ? '+' : '';
                html += `<span style="display:inline-flex; gap:0.5rem; align-items:center;">
                    <strong style="color:#f8fafc;">${asset.name}</strong> 
                    <span style="font-variant-numeric: tabular-nums;">$${Number(info.price).toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span> 
                    <span style="color:${color}; font-size:0.75rem;">${sign}${Number(info.change24h).toFixed(2)}%</span>
                </span><span style="color:#334155; margin:0 0.5rem;">|</span>`;
            });
            tickerEl.innerHTML = html;
        }
    } catch (e) {
        console.error("Telemetry update error:", e);
    }
}

async function updateEagleWolfCatalysts() {
    try {
        const res = await fetch('/api/catalysts', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        
        const titleEl = document.getElementById('sec2-row1-title');
        const timeEl = document.getElementById('sec2-row1-time');
        const descEl = document.getElementById('sec2-row1-desc');
        
        if (data.news && data.news.length > 0) {
            const item = data.news[0];
            if (titleEl) titleEl.textContent = item.title || item.headline || 'Institutional Market Update';
            if (timeEl) timeEl.textContent = item.time || new Date().toLocaleTimeString();
            if (descEl) descEl.textContent = item.description || item.summary || 'Live RSS telemetry active';
        }
    } catch (e) {
        console.error("Catalysts update error:", e);
    }
}

setInterval(() => {
    updateEagleWolfTelemetry();
    updateEagleWolfCatalysts();
}, 15000);

window.addEventListener('DOMContentLoaded', () => {
    updateEagleWolfTelemetry();
    updateEagleWolfCatalysts();
});


async function updateEagleWolfTickerAndNews() {
    try {
        const res = await fetch('/api/telemetry', { cache: 'no-store' });
        if (res.ok) {
            const data = await res.json();
            const tickerEl = document.getElementById('ew-inst-ticker');
            if (tickerEl && data.prices) {
                let html = '';
                const assets = [
                    { key: 'btc', name: 'BTC' },
                    { key: 'eth', name: 'ETH' },
                    { key: 'sol', name: 'SOL' },
                    { key: 'jitosol', name: 'JitoSOL' },
                    { key: 'sui', name: 'SUI' },
                    { key: 'link', name: 'LINK' }
                ];
                assets.forEach(asset => {
                    const info = data.prices[asset.key] || { price: 0, chg_24h: 0 };
                    const p = Number(info.price || 0);
                    const c = Number(info.chg_24h || 0);
                    const color = c >= 0 ? '#22c55e' : '#ef4444';
                    const sign = c >= 0 ? '+' : '';
                    html += `<span style="display:inline-flex; gap:0.4rem; align-items:center; margin-right: 1.5rem;">
                        <strong style="color:#f8fafc;">${asset.name}</strong>
                        <span style="font-variant-numeric: tabular-nums;">$${p.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                        <span style="color:${color}; font-size:0.75rem;">${sign}${c.toFixed(2)}%</span>
                    </span>`;
                });
                tickerEl.innerHTML = html;
            }
        }
        
        const catRes = await fetch('/api/catalysts', { cache: 'no-store' });
        if (catRes.ok) {
            const catData = await catRes.json();
            if (catData && Array.isArray(catData.headlines) && catData.headlines.length > 0) {
                const r1 = catData.headlines[0];
                const r2 = catData.headlines[1] || r1;
                
                const t1 = document.getElementById('sec2-row1-title');
                const time1 = document.getElementById('sec2-row1-time');
                const desc1 = document.getElementById('sec2-row1-desc');
                if (t1) t1.textContent = r1.title;
                if (time1) time1.textContent = r1.source || 'RSS Wire';
                if (desc1) desc1.textContent = r1.link ? r1.link : 'Live Institutional Feed';
                
                const t2 = document.getElementById('sec2-row2-title');
                const time2 = document.getElementById('sec2-row2-time');
                const desc2 = document.getElementById('sec2-row2-desc');
                if (t2) t2.textContent = r2.title;
                if (time2) time2.textContent = r2.source || 'RSS Wire';
                if (desc2) desc2.textContent = r2.link ? r2.link : 'Live Institutional Feed';
            }
        }
    } catch (e) {
        console.error("Ticker and news update error:", e);
    }
}

setInterval(updateEagleWolfTickerAndNews, 10000);
updateEagleWolfTickerAndNews();
