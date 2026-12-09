import json
import pathlib
import re
import subprocess
import sys
from datetime import datetime, timezone
import requests

SITE_URL = "https:" + chr(47) + chr(47) + "eaglewolftrading" + chr(46) + "onrender" + chr(46) + "com"
ISSUES = []
FIXES_APPLIED = []

def check_endpoints():
    # 1. Audit /api/telemetry
    try:
        r = requests.get(f"{SITE_URL}/api/telemetry", timeout=10)
        data = r.json() if r.status_code == 200 else {}
        if not data.get("ok") or not data.get("btc") or not data.get("sol") or not data.get("jitosol"):
            ISSUES.append(f"Telemetry degraded: status={r.status_code}, payload={data}")
    except Exception as e:
        ISSUES.append(f"Telemetry unreachable: {e}")

    # 2. Audit /api/catalysts
    try:
        rc = requests.get(f"{SITE_URL}/api/catalysts", timeout=10)
        cdata = rc.json() if rc.status_code == 200 else {}
        if not cdata.get("ok"):
            ISSUES.append(f"Catalysts degraded: status={rc.status_code}, payload={cdata}")
    except Exception as e:
        ISSUES.append(f"Catalysts unreachable: {e}")

    # 3. Audit rendered HTML for leftover hardcoded stale dates
    try:
        rh = requests.get(SITE_URL, timeout=10)
        html = rh.text
        for stale_str in ("December 6, 2026", "$46,745.72", "$61.33", "$74.79", "45.10% LTV"):
            if stale_str in html:
                ISSUES.append(f"Stale hardcoded string detected in live HTML: {stale_str}")
        if "ew-live-clock" not in html:
            ISSUES.append("Missing #ew-live-clock element in live HTML")
        if "sec2-live-pill" not in html:
            ISSUES.append("Missing #sec2-live-pill element in live HTML")
    except Exception as e:
        ISSUES.append(f"Homepage unreachable: {e}")

def auto_heal():
    p_html = pathlib.Path("index.html")
    if p_html.exists():
        h = p_html.read_text(encoding="utf-8", errors="ignore")
        orig = h
        stale_replacements = {
            "$46,745.72": "Syncing BTC...",
            "$61.33": "Syncing SOL...",
            "$74.79": "Syncing JitoSOL...",
            "45.10% LTV": "SYNCING LTV",
        }
        for old_s, new_s in stale_replacements.items():
            if old_s in h:
                h = h.replace(old_s, new_s)
                FIXES_APPLIED.append(f"Replaced stale string {old_s} in index.html")
        if h != orig:
            p_html.write_text(h, encoding="utf-8")

def verify_syntax():
    subprocess.run([sys.executable, "-m", "py_compile", "main.py"], check=True)
    if pathlib.Path("live_updater.js").exists():
        # Verify balanced braces/parentheses in JS without requiring Node
        js = pathlib.Path("live_updater.js").read_text(encoding="utf-8")
        if js.count("{") != js.count("}") or js.count("(") != js.count(")"):
            raise RuntimeError("Unbalanced braces or parentheses in live_updater.js")

if __name__ == "__main__":
    print(f"[{datetime.now(timezone.utc).isoformat()}] Auditing {SITE_URL}...")
    check_endpoints()
    if not ISSUES:
        print("OK: Zero discrepancies detected.")
        sys.exit(0)

    print("DISCREPANCIES FOUND:")
    for item in ISSUES:
        print(" -", item)

    auto_heal()
    if FIXES_APPLIED:
        verify_syntax()
        print("AUTO-FIXES APPLIED:")
        for f in FIXES_APPLIED:
            print(" *", f)
        sys.exit(2)  # Exit code 2 signals CI/CD to commit & push
    sys.exit(1)      # Exit code 1 signals alert needed (manual/LLM review)
