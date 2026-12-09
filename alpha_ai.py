import json
import os
import pathlib
import subprocess
import sys
from datetime import datetime, timezone
import requests

D, S = chr(46), chr(47)
SITE_URL = "https:" + S + S + "eaglewolftrading" + D + "onrender" + D + "com"
GEMINI_URL = "https:" + S + S + "generativelanguage" + D + "googleapis" + D + "com" + S + "v1beta" + S + "models" + S + "gemini-3.5-flash-lite:generateContent"
ISSUES = []
FIXES = []

def wake_render():
    for _ in range(3):
        try:
            r = requests.get(SITE_URL + "/api/telemetry", timeout=35)
            if r.status_code == 200:
                return
        except Exception:
            pass

def check_endpoints():
    for ep, name in (("/api/telemetry", "Telemetry"), ("/api/catalysts", "Catalysts")):
        try:
            r = requests.get(SITE_URL + ep, timeout=25)
            data = r.json() if r.status_code == 200 else {}
            if not data.get("ok"):
                ISSUES.append(f"[Alpha AI] {name} API degraded: status={r.status_code}")
        except Exception as e:
            ISSUES.append(f"[Alpha AI] {name} API unreachable: {e}")

def check_visual_dom():
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        for vp, w, h in (("desktop", 1440, 900), ("mobile", 390, 844)):
            ctx = browser.new_context(viewport={"width": w, "height": h})
            page = ctx.new_page()
            errs = []
            page.on("pageerror", lambda err: errs.append(str(err)))
            page.goto(SITE_URL, wait_until="networkidle", timeout=30000)
            page.wait_for_timeout(4500)
            if page.evaluate("document.documentElement.scrollWidth > window.innerWidth"):
                ISSUES.append(f"[Alpha AI] Horizontal scroll on {vp} ({w}x{h})")
            prices = page.locator(".big-price").all_inner_texts()
            if len(prices) < 3 or any("$" not in t or "OFFLINE" in t for t in prices):
                ISSUES.append(f"[Alpha AI] Prices invalid on {vp}: {prices}")
            if "OFFLINE" in page.locator("#ew-live-label").inner_text():
                ISSUES.append(f"[Alpha AI] Top status pill OFFLINE on {vp}")
            if "OFFLINE" in page.locator("#sec2-live-label").inner_text():
                ISSUES.append(f"[Alpha AI] Section 2 pill OFFLINE on {vp}")
            if "Next Sync:" not in page.locator("#ew-live-clock").inner_text():
                ISSUES.append(f"[Alpha AI] 60s countdown missing on {vp}")
            if errs:
                ISSUES.append(f"[Alpha AI] JS runtime error on {vp}: {errs}")
            ctx.close()
        browser.close()

def deterministic_heal():
    p = pathlib.Path("index.html")
    if p.exists():
        txt = p.read_text(encoding="utf-8", errors="ignore")
        orig = txt
        for old_s, new_s in (("$46,745.72", "Syncing BTC..."), ("$61.33", "Syncing SOL..."), ("$74.79", "Syncing JitoSOL...")):
            if old_s in txt:
                txt = txt.replace(old_s, new_s)
                FIXES.append(f"Replaced {old_s} in index.html")
        if txt != orig:
            p.write_text(txt, encoding="utf-8")

def ai_heal(report: str) -> bool:
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not key:
        return False
    m_code = pathlib.Path("main.py").read_text(encoding="utf-8") if pathlib.Path("main.py").exists() else ""
    j_code = pathlib.Path("live_updater.js").read_text(encoding="utf-8") if pathlib.Path("live_updater.js").exists() else ""
    prompt = f"Fix these Alpha AI watchdog issues:\n{report}\nReturn ONLY valid JSON with optional keys 'main.py' and 'live_updater.js'.\n=== main.py ===\n{m_code}\n=== live_updater.js ===\n{j_code}"
    r = requests.post(GEMINI_URL, params={"key": key}, json={"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1}}, timeout=45)
    r.raise_for_status()
    patches = json.loads(r.json()["candidates"][0]["content"]["parts"][0]["text"])
    changed = False
    for fn in ("main.py", "live_updater.js"):
        if fn in patches and isinstance(patches[fn], str) and len(patches[fn].strip()) > 100:
            fp = pathlib.Path(fn)
            bak = fp.read_text(encoding="utf-8")
            fp.write_text(patches[fn], encoding="utf-8")
            try:
                if fn == "main.py":
                    subprocess.run((sys.executable, "-m", "py_compile", "main.py"), check=True)
                elif patches[fn].count("{") != patches[fn].count("}") or patches[fn].count("(") != patches[fn].count(")"):
                    raise RuntimeError("Unbalanced JS delimiters")
                changed = True
            except Exception:
                fp.write_text(bak, encoding="utf-8")
    return changed

def run():
    print(f"[{datetime.now(timezone.utc).isoformat()}] [Alpha AI] Auditing {SITE_URL}...")
    wake_render()
    check_endpoints()
    check_visual_dom()
    if not ISSUES:
        print("[Alpha AI] PASS: All APIs, live prices, 60s clock, and desktop/mobile layouts verified!")
        return 0
    report = "\n".join(ISSUES)
    print(report)
    deterministic_heal()
    if FIXES:
        subprocess.run((sys.executable, "-m", "py_compile", "main.py"), check=True)
        print("[Alpha AI] Deterministic fixes applied:", FIXES)
        return 2
    if ai_heal(report):
        print("[Alpha AI] AI PR patch generated & verified.")
        return 3
    return 1

if __name__ == "__main__":
    sys.exit(run())
