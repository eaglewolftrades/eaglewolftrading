(function () {
  let userTouchedSliders = false;
  let lastPriceSuccessMs = 0, lastPriceSource = "";
  let lastCatSuccessMs = 0, lastCatSource = "";
  let refreshCountdown = 60;
  let pricePollTicks = 0;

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
    if (lastPriceSuccessMs > 0) { const a = Math.floor((Date.now() - lastPriceSuccessMs) / 1000); a <= 35 ? setPill("ew-live-status-pill", "ew-live-dot", "ew-live-label", true, "LIVE PRICES (" + lastPriceSource + ") • " + a + "s ago • " + timerStr) : markPricesOffline("PRICES OFFLINE / STALE (" + a + "s)"); }
    if (lastCatSuccessMs > 0) { const ca = Math.floor((Date.now() - lastCatSuccessMs) / 1000); ca <= 95 ? setPill("sec2-live-pill", "sec2-live-dot", "sec2-live-label", true, "LIVE NEWS & FEEDS (" + lastCatSource + ") • " + ca + "s ago") : markCatOffline("CATALYSTS STALE (" + ca + "s)"); }
    pricePollTicks += 1;
    if (pricePollTicks >= 10) { pricePollTicks = 0; refreshTelemetry(); }
    if (refreshCountdown > 1) { refreshCountdown -= 1; } else { refreshCountdown = 60; refreshCatalysts(); refreshFomc(); }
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
    if (lastPriceSuccessMs > 0) { const a = Math.floor((Date.now() - lastPriceSuccessMs) / 1000); a <= 35 ? setPill("ew-live-status-pill", "ew-live-dot", "ew-live-label", true, "LIVE PRICES (" + lastPriceSource + ") • " + a + "s ago • " + timerStr) : markPricesOffline("PRICES OFFLINE / STALE (" + a + "s)"); }
    if (lastCatSuccessMs > 0) { const ca = Math.floor((Date.now() - lastCatSuccessMs) / 1000); ca <= 95 ? setPill("sec2-live-pill", "sec2-live-dot", "sec2-live-label", true, "LIVE NEWS & FEEDS (" + lastCatSource + ") • " + ca + "s ago") : markCatOffline("CATALYSTS STALE (" + ca + "s)"); }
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
