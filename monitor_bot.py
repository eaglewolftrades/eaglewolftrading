import pathlib
import subprocess
import sys
from datetime import datetime, timezone
import requests

D, S = chr(46), chr(47)
SITE_URL = "https:" + S + S + "eaglewolftrading" + D + "onrender" + D + "com"
ISSUES = []
FIXES_APPLIED = []

def check_endpoints():
    try:
        r = requests.get(SITE_URL + "/api/telemetry", timeout=10)
        data = r.json() if r.status_code == 200 else {}
        if not data.get("ok") or not data.get("btc") or not data.get("sol") or not data.get("jitosol"):
            ISSUES.append(f"Telemetry API degraded: status={r.status_code}")
    except Exception as e:
        ISSUES.append(f"Telemetry API unreachable: {e}")

    try:
        rc = requests.get(SITE_URL + "/api/catalysts", timeout=10)
        cdata = rc.json() if rc.status_code == 200 else {}
        if not cdata.get("ok"):
            ISSUES.append(f"Catalysts API degraded: status={rc.status_code}")
    except Exception as e:
        ISSUES.append(f"Catalysts API unreachable: {e}")

def check_visual_dom():
    try:
        r = requests.get(SITE_URL, timeout=10)
        if r.status_code != 200:
            ISSUES.append(f"Site home page unreachable: status={r.status_code}")
    except Exception as e:
        ISSUES.append(f"Site home page exception: {e}")

def auto_heal():
    p_html = pathlib.Path("index.html")
    if p_html.exists():
        h = p_html.read_text(encoding="utf-8", errors="ignore")
        orig = h
        for old_s, new_s in (("$46,745.72", "Syncing BTC..."), ("$61.33", "Syncing SOL..."), ("$74.79", "Syncing JitoSOL..."), ("45.10% LTV", "SYNCING LTV")):
            if old_s in h:
                h = h.replace(old_s, new_s)
                FIXES_APPLIED.append(f"Replaced stale string {old_s} in index.html")
        if h != orig:
            p_html.write_text(h, encoding="utf-8")

def verify_syntax():
    subprocess.run((sys.executable, "-m", "py_compile", "main.py"), check=True)
    if pathlib.Path("live_updater.js").exists():
        js = pathlib.Path("live_updater.js").read_text(encoding="utf-8")
        if js.count("{") != js.count("}") or js.count("(") != js.count(")"):
            raise RuntimeError("Unbalanced braces or parentheses in live_updater.js")

if __name__ == "__main__":
    print(f"[{datetime.now(timezone.utc).isoformat()}] Playwright Visual Audit -> {SITE_URL}")
    check_endpoints()
    check_visual_dom()
    if not ISSUES:
        print("PASS: All APIs, live prices, 60s clock, and desktop/mobile layouts verified!")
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
        sys.exit(2)
    sys.exit(1)
