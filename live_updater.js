(function () {
  let userTouchedSliders = false;
  let lastSuccessMs = 0;
  let lastSource = "";

  ["jitoSlider", "solSlider", "paySlider"].forEach(function (id) {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener("input", function () { userTouchedSliders = true; });
    }
  });

  function setStatus(isOnline, text) {
    const pill = document.getElementById("ew-live-status-pill");
    const dot = document.getElementById("ew-live-dot");
    const lbl = document.getElementById("ew-live-label");
    if (!pill || !dot || !lbl) return;
    if (isOnline) {
      pill.style.background = "rgba(20, 83, 45, 0.85)";
      pill.style.borderColor = "#22c55e";
      pill.style.color = "#bbf7d0";
      dot.style.background = "#22c55e";
      dot.style.boxShadow = "0 0 12px #22c55e";
    } else {
      pill.style.background = "rgba(127, 29, 29, 0.92)";
      pill.style.borderColor = "#ef4444";
      pill.style.color = "#fecaca";
      dot.style.background = "#ef4444";
      dot.style.boxShadow = "0 0 12px #ef4444";
    }
    lbl.textContent = text;
  }

  function fmtUSD(n) {
    return "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function fmtCompact(n) {
    if (!n || n <= 0) return null;
    if (n >= 1e9) return "~$" + (n / 1e9).toFixed(2) + "B";
    if (n >= 1e6) return "~$" + (n / 1e6).toFixed(1) + "M";
    return fmtUSD(n);
  }

  function setChangeBadge(el, chg) {
    if (!el) return;
    const isPos = chg >= 0;
    el.textContent = (isPos ? "+" : "") + chg.toFixed(2) + "% 24H Live";
    el.classList.remove("text-green", "text-red");
    el.classList.add(isPos ? "text-green" : "text-red");
  }

  function markAllOffline(reason) {
    setStatus(false, reason || "PRICES OFFLINE • NO LIVE FEED");

    const bigPrices = Array.from(document.querySelectorAll(".big-price"));
    const priceChanges = Array.from(document.querySelectorAll(".price-change"));
    const priceSubnotes = Array.from(document.querySelectorAll(".price-subnote"));
    const regimeTags = Array.from(document.querySelectorAll(".regime-tag"));

    bigPrices.forEach(function (el) {
      el.textContent = "OFFLINE";
      el.style.color = "#ef4444";
    });

    priceChanges.forEach(function (el) {
      el.textContent = "FEED DISCONNECTED";
      el.classList.remove("text-green");
      el.classList.add("text-red");
    });

    priceSubnotes.forEach(function (el) {
      el.textContent = "Live telemetry offline • Reconnecting...";
    });

    if (regimeTags.at(2)) {
      regimeTags.at(2).innerHTML = "FEED OFFLINE /<br />LTV PAUSED";
      regimeTags.at(2).classList.remove("tag-green", "tag-amber");
      regimeTags.at(2).classList.add("tag-red");
    }

    const fomcBar = document.getElementById("fomc-bar-text");
    if (fomcBar) {
      fomcBar.textContent = "FOMC & Market Feeds Offline • Waiting for connection...";
    }
  }

  function updateClock() {
    const now = new Date();
    const est = now.toLocaleString("en-US", { timeZone: "America/New_York", weekday: "long", month: "long", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const utc = now.toLocaleString("en-US", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", hour12: false });
    const isOnline = navigator.onLine && lastSuccessMs > 0 && ((Date.now() - lastSuccessMs) / 1000) <= 35;

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeValue && node.nodeValue.includes("Morpho JitoSOL-USDC Protocol")) {
        node.nodeValue = est + " EST (" + utc + " UTC) • Morpho JitoSOL-USDC Protocol • " + (isOnline ? "LIVE" : "OFFLINE");
        break;
      }
    }

    if (!navigator.onLine) {
      markAllOffline("PRICES OFFLINE • BROWSER DISCONNECTED");
      return;
    }

    if (lastSuccessMs > 0) {
      const age = Math.floor((Date.now() - lastSuccessMs) / 1000);
      if (age <= 35) {
        setStatus(true, "LIVE PRICES (" + lastSource + ") • Updated " + age + "s ago");
      } else {
        markAllOffline("PRICES OFFLINE / STALE (" + age + "s)");
      }
    }
  }

  async function refreshFomcBar() {
    if (!navigator.onLine) return;
    try {
      const r = await fetch("/api/fomc", { cache: "no-store" });
      const d = await r.json();
      const list = Array.isArray(d.fomc_odds) ? d.fomc_odds : [];
      const curEv = list.find(function (e) { return (e.event || "").includes("Dec"); }) || list.at(0);
      if (curEv && Array.isArray(curEv.outcomes) && curEv.outcomes.length) {
        const sorted = curEv.outcomes.slice().sort(function (a, b) { return b.probability_pct - a.probability_pct; });
        const top = sorted.at(0);
        const barEl = document.getElementById("fomc-bar-text");
        if (barEl) {
          barEl.textContent = curEv.event + ": " + top.outcome + " (" + top.probability_pct.toFixed(1) + "% Polymarket)";
        }
      }
    } catch (e) {}
  }

  async function refreshTelemetry() {
    if (!navigator.onLine) {
      markAllOffline("PRICES OFFLINE • BROWSER DISCONNECTED");
      return;
    }
    try {
      const r = await fetch("/api/telemetry", { cache: "no-store" });
      if (!r.ok) { markAllOffline("PRICES OFFLINE • API ERROR (" + r.status + ")"); return; }
      const d = await r.json();
      if (!d || !d.ok || !d.btc || !d.sol || !d.jitosol) { markAllOffline("PRICES OFFLINE • UPSTREAM FEED UNREACHABLE"); return; }

      const bigPrices = Array.from(document.querySelectorAll(".big-price"));
      const priceChanges = Array.from(document.querySelectorAll(".price-change"));
      const priceSubnotes = Array.from(document.querySelectorAll(".price-subnote"));
      const statVals = Array.from(document.querySelectorAll(".stat-v"));
      const regimeTags = Array.from(document.querySelectorAll(".regime-tag"));

      bigPrices.forEach(function (el) { el.style.color = ""; });

      // CARD 1: BTC
      if (bigPrices.at(0)) bigPrices.at(0).textContent = fmtUSD(d.btc.price);
      setChangeBadge(priceChanges.at(0), d.btc.chg_24h);
      if (priceSubnotes.at(0)) priceSubnotes.at(0).textContent = "Live Spot: " + fmtUSD(d.btc.price) + " • Sweep Floor: $40,782.00";
      const bMc = fmtCompact(d.btc.mcap); if (bMc && statVals.at(0)) statVals.at(0).textContent = bMc;
      const bVl = fmtCompact(d.btc.vol_24h); if (bVl && statVals.at(1)) statVals.at(1).textContent = bVl;

      // CARD 2: SOL
      if (bigPrices.at(1)) bigPrices.at(1).textContent = fmtUSD(d.sol.price);
      setChangeBadge(priceChanges.at(1), d.sol.chg_24h);
      if (priceSubnotes.at(1)) priceSubnotes.at(1).textContent = "Live Spot: " + fmtUSD(d.sol.price) + " • 90-Session Low: $53.33";
      const sMc = fmtCompact(d.sol.mcap); if (sMc && statVals.at(3)) statVals.at(3).textContent = sMc;
      const sVl = fmtCompact(d.sol.vol_24h); if (sVl && statVals.at(4)) statVals.at(4).textContent = sVl;

      // CARD 3: JITOSOL & MORPHO VAULT
      if (bigPrices.at(2)) bigPrices.at(2).textContent = fmtUSD(d.jitosol.price);
      setChangeBadge(priceChanges.at(2), d.jitosol.chg_24h);
      if (priceSubnotes.at(2)) priceSubnotes.at(2).textContent = "Live Spot: " + fmtUSD(d.jitosol.price) + " • Liq. Floor $53.97";
      const jMc = fmtCompact(d.jitosol.mcap); if (jMc && statVals.at(6)) statVals.at(6).textContent = jMc;
      const jVl = fmtCompact(d.jitosol.vol_24h); if (jVl && statVals.at(7)) statVals.at(7).textContent = jVl;

      // Dynamic Vault LTV & Cushion
      const coll = 429.82 * d.jitosol.price;
      const ltv = (14497.92 / coll) * 100;

      if (regimeTags.at(2)) {
        regimeTags.at(2).innerHTML = (ltv < 50 ? "HEALTHY VAULT /<br />" : "CAUTION /<br />") + ltv.toFixed(2) + "% LTV";
        regimeTags.at(2).classList.remove("tag-red", "tag-green", "tag-amber");
        regimeTags.at(2).classList.add(ltv < 50 ? "tag-green" : "tag-amber");
      }

      // Update Preset 0 Button ("Current Live")
      const preset0 = document.querySelector(".btn-preset");
      if (preset0) {
        preset0.setAttribute("data-jito", d.jitosol.price.toFixed(2));
        preset0.setAttribute("data-sol", d.sol.price.toFixed(2));
        preset0.textContent = "Current Live (" + fmtUSD(d.jitosol.price) + " JitoSOL)";
      }

      // Update Interactive Sliders & Stress-Test Outputs
      if (!userTouchedSliders) {
        const js = document.getElementById("jitoSlider");
        const ss = document.getElementById("solSlider");
        if (js) {
          js.value = d.jitosol.price.toFixed(2);
          js.dispatchEvent(new Event("input"));
        }
        if (ss) {
          ss.value = d.sol.price.toFixed(2);
          ss.dispatchEvent(new Event("input"));
        }
        userTouchedSliders = false;
      }

      lastSuccessMs = Date.now();
      lastSource = d.source || "Live";
      setStatus(true, "LIVE PRICES (" + lastSource + ") • Updated 0s ago");
      refreshFomcBar();
    } catch (e) {
      markAllOffline("PRICES OFFLINE • CONNECTION LOST");
    }
  }

  window.addEventListener("offline", function () {
    markAllOffline("PRICES OFFLINE • BROWSER DISCONNECTED");
  });

  window.addEventListener("online", function () {
    setStatus(false, "RECONNECTING TO LIVE FEED...");
    refreshTelemetry();
  });

  updateClock();
  setInterval(updateClock, 1000);
  refreshFomcBar();
  refreshTelemetry();
  setInterval(refreshTelemetry, 12000);
})();
