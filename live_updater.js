(function () {
  let userTouchedSliders = false;
  let lastPriceSuccessMs = 0, lastPriceSource = "";
  let lastCatSuccessMs = 0, lastCatSource = "";
  let refreshCountdown = 60, pricePollTicks = 0;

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

  function fmtUSD(n) { const v = Number(n), dec = v < 10 ? 4 : 2; return "$" + v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
  function fmtCompact(n) { return (!n || n <= 0) ? null : n >= 1e9 ? "~$" + (n / 1e9).toFixed(2) + "B" : n >= 1e6 ? "~$" + (n / 1e6).toFixed(1) + "M" : fmtUSD(n); }
  function fmtElapsed(sec) {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    if (h > 0) return h + "h " + String(m).padStart(2, "0") + "m " + String(r).padStart(2, "0") + "s";
    if (m > 0) return m + "m " + String(r).padStart(2, "0") + "s";
    return r + "s";
  }
  function setChg(el, c) { if (!el) return; el.textContent = (c >= 0 ? "+" : "") + c.toFixed(2) + "% 24H Live"; el.classList.remove("text-green", "text-red"); el.classList.add(c >= 0 ? "text-green" : "text-red"); }

  function updateClock() {
    const now = new Date();
    const est = now.toLocaleString("en-US", { timeZone: "America/New_York", weekday: "long", month: "long", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const utc = now.toLocaleString("en-US", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
    const ok = navigator.onLine && lastPriceSuccessMs > 0 && ((Date.now() - lastPriceSuccessMs) / 1000) <= 35;
    const timerStr = navigator.onLine ? ("News Sync: " + fmtElapsed(refreshCountdown)) : "SYNC PAUSED";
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
      if (bp.at(1)) { bp.at(1).style.color = ""; bp.at(1).textContent = fmtUSD(d.sol.price); } setChg(pc.at(1), d.sol.chg_24h); if (ps.at(1)) ps.at(1).textContent = "Live Spot: " + fmtUSD(d.sol.price) + " • 90-Session Low: $53.33";
      const sMc = fmtCompact(d.sol.mcap); if (sMc && sv.at(3)) sv.at(3).textContent = sMc; const sVl = fmtCompact(d.sol.vol_24h); if (sVl && sv.at(4)) sv.at(4).textContent = sVl;
      if (bp.at(2)) { bp.at(2).style.color = ""; bp.at(2).textContent = fmtUSD(d.jitosol.price); } setChg(pc.at(2), d.jitosol.chg_24h); if (ps.at(2)) ps.at(2).textContent = "Live Spot: " + fmtUSD(d.jitosol.price) + " • Liq. Floor $53.97";
      const jMc = fmtCompact(d.jitosol.mcap); if (jMc && sv.at(6)) sv.at(6).textContent = jMc; const jVl = fmtCompact(d.jitosol.vol_24h); if (jVl && sv.at(7)) sv.at(7).textContent = jVl;

      if (rt.at(2)) { rt.at(2).textContent = (ltv < 50 ? "HEALTHY VAULT • " : "CAUTION • ") + ltv.toFixed(2) + "% LTV"; rt.at(2).classList.remove("tag-red", "tag-green", "tag-amber"); rt.at(2).classList.add(ltv < 50 ? "tag-green" : "tag-amber"); }
      const gf = document.getElementById("morpho-gauge-fill"), gl = document.getElementById("morpho-gauge-label");
      if (gf && gl) { const w = Math.max(8, Math.min(300, Math.round((ltv / 62.5) * 300))); gf.setAttribute("width", String(w)); const col = ltv < 50 ? "#22c55e" : (ltv < 55 ? "#f59e0b" : "#ef4444"); gf.setAttribute("fill", col); gl.style.color = col; gl.textContent = ltv.toFixed(2) + "% / 62.50% Max"; }
      const cm = document.getElementById("chk-momentum-live"), cl = document.getElementById("chk-ltv-live"), c3b = document.getElementById("card3-ltv-bullet");
      if (cm) cm.textContent = "BTC " + fmtUSD(d.btc.price) + " (" + (d.btc.chg_24h >= 0 ? "+" : "") + d.btc.chg_24h.toFixed(2) + "%); SOL " + fmtUSD(d.sol.price);
      if (cl) cl.textContent = ltv.toFixed(2) + "% LTV vs. 62.50% liq; $53.97 JitoSOL floor";
      if (c3b) c3b.textContent = ltv.toFixed(2) + "% vs. 62.50% Liq.";
      const p0 = document.querySelector(".btn-preset");
      if (p0) { p0.setAttribute("data-jito", d.jitosol.price.toFixed(2)); p0.setAttribute("data-sol", d.sol.price.toFixed(2)); p0.textContent = "Current Live (" + fmtUSD(d.jitosol.price) + " JitoSOL)"; }
      if (!userTouchedSliders) { const js = document.getElementById("jitoSlider"), ss = document.getElementById("solSlider"); if (js) { js.value = d.jitosol.price.toFixed(2); js.dispatchEvent(new Event("input")); } if (ss) { ss.value = d.sol.price.toFixed(2); ss.dispatchEvent(new Event("input")); } userTouchedSliders = false; }
      lastPriceSuccessMs = Date.now(); lastPriceSource = d.source || "Live";
    } catch (e) { markPricesOffline("PRICES ERROR: " + (e && e.message ? e.message : "CONNECTION LOST")); }
  }

  window.addEventListener("offline", function () { markPricesOffline("PRICES OFFLINE • BROWSER DISCONNECTED"); markCatOffline("CATALYSTS OFFLINE"); });
  window.addEventListener("online", function () { refreshCountdown = 60; refreshTelemetry(); refreshCatalysts(); refreshFomc(); refreshPerps(); });
  refreshFomc(); refreshTelemetry(); refreshCatalysts(); refreshPerps(); updateClock(); setInterval(updateClock, 1000); setInterval(refreshPerps, 15000);
})();
