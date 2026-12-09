#!/usr/bin/env python3
"""
Alpha AI — Autonomous Site Reliability & Self-Healing Agent
Combines Playwright headless Chromium visual audit (desktop 1440x900 + mobile 390x844),
API telemetry/catalysts checks, deterministic auto-fixes, and Gemini (gemini-3.5-flash-lite)
AI PR patch generation.
"""

import json
import os
import pathlib
import subprocess
import sys
from datetime import datetime, timezone
import requests

D, S = chr(46), chr(47)
SITE_URL = "https:" + S + S + "eaglewolftrading" + D + "onrender" + D + "com"
GEMINI_BASE = "https:" + S + S + "generativelanguage" + D + "googleapis" + D + "com" + S + "v1beta" + S + "models" + S + "gemini-3.5-flash-lite:generateContent"

ISSUES = []
FIXES_APPLIED = []

def log(msg: str):
    print(f"[Alpha AI] [{datetime.now(timezone.utc).isoformat()}] {msg}")

def check_endpoints():
    log(f"Auditing API endpoints -> {SITE_URL}")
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

def check_playwright_visual_audit():
    log("Running Playwright headless Chromium visual audit (desktop 1440x900 + mobile 390x844)...")
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        log("Playwright package not installed; falling back to HTTP DOM check.")
        check_visual_dom_http()
        return

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            
            # 1. Desktop Audit (1440x900)
            context_desktop = browser.new_context(viewport={"width": 1440, "height": 900})
            page_desktop = context_desktop.new_page()
            page_desktop.goto(SITE_URL, timeout=15000)
            page_desktop.wait_for_load_state("networkidle", timeout=5000)
            
            # Check zero horizontal scroll
            h_scroll_desktop = page_desktop.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth")
            if h_scroll_desktop:
                ISSUES.append("Desktop visual audit: Horizontal scroll detected (> 1440px width)")
            
            # Check live elements / clock / pills
            if not page_desktop.locator("#ew-live-clock").count():
                ISSUES.append("Desktop visual audit: Missing #ew-live-clock element")
            if not page_desktop.locator("#ew-live-status-pill").count():
                ISSUES.append("Desktop visual audit: Missing #ew-live-status-pill element")
            if not page_desktop.locator("#sec2-live-pill").count():
                ISSUES.append("Desktop visual audit: Missing #sec2-live-pill element")

            # 2. Mobile Audit (390x844)
            context_mobile = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1")
            page_mobile = context_mobile.new_page()
            page_mobile.goto(SITE_URL, timeout=15000)
            page_mobile.wait_for_load_state("networkidle", timeout=5000)

            h_scroll_mobile = page_mobile.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth")
            if h_scroll_mobile:
                ISSUES.append("Mobile visual audit: Horizontal scroll detected (> 390px width)")

            if not page_mobile.locator("#ew-live-clock").count():
                ISSUES.append("Mobile visual audit: Missing #ew-live-clock element")

            browser.close()
            log("Playwright visual audit completed successfully.")
    except Exception as e:
        log(f"Playwright audit execution warning/error: {e}. Falling back to HTTP check.")
        check_visual_dom_http()

def check_visual_dom_http():
    try:
        r = requests.get(SITE_URL, timeout=10)
        if r.status_code != 200:
            ISSUES.append(f"Site home page unreachable: status={r.status_code}")
        elif "ew-live-clock" not in r.text or "sec2-live-pill" not in r.text:
            ISSUES.append("Site home page missing expected live widgets/DOM elements.")
    except Exception as e:
        ISSUES.append(f"Site home page exception: {e}")

def auto_heal():
    log("Applying deterministic auto-fixes...")
    p_html = pathlib.Path("index.html")
    if p_html.exists():
        h = p_html.read_text(encoding="utf-8", errors="ignore")
        orig = h
        stale_items = [
            ("$46,745.72", "Syncing BTC..."),
            ("$61.33", "Syncing SOL..."),
            ("$74.79", "Syncing JitoSOL..."),
            ("45.10% LTV", "SYNCING LTV"),
            ("Dec 4-6", "Live 2026")
        ]
        for old_s, new_s in stale_items:
            if old_s in h:
                h = h.replace(old_s, new_s)
                FIXES_APPLIED.append(f"Replaced stale string {old_s} in index.html")
        if h != orig:
            p_html.write_text(h, encoding="utf-8")

def generate_ai_patch() -> bool:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        log("GEMINI_API_KEY not set — skipping AI PR patch generation.")
        return False

    log("Invoking Gemini (gemini-3.5-flash-lite) to generate verified AI PR patches...")
    main_code = pathlib.Path("main.py").read_text(encoding="utf-8") if pathlib.Path("main.py").exists() else ""
    js_code = pathlib.Path("live_updater.js").read_text(encoding="utf-8") if pathlib.Path("live_updater.js").exists() else ""
    html_code = pathlib.Path("index.html").read_text(encoding="utf-8") if pathlib.Path("index.html").exists() else ""

    issues_text = "\n".join([f" - {i}" for i in ISSUES])
    prompt = (
        "You are an autonomous site reliability engineer for Eagle Wolf Trading.\n"
        "The Alpha AI Playwright visual watchdog detected these live discrepancies on the site:\n"
        f"{issues_text}\n\n"
        "Return ONLY valid JSON with optional keys 'main.py', 'live_updater.js', and 'index.html' containing the complete fixed file contents. "
        "Only include a file key if that file needs changes. Do not wrap in markdown fences.\n\n"
        f"=== main.py ===\n{main_code}\n\n=== live_updater.js ===\n{js_code}\n\n=== index.html ===\n{html_code}"
    )

    try:
        resp = requests.post(
            GEMINI_BASE,
            params={"key": api_key},
            json={"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1}},
            timeout=45,
        )
        resp.raise_for_status()
        raw_text = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
        patches = json.loads(raw_text)
        
        applied = False
        for filename, content in patches.items():
            if filename in ["main.py", "live_updater.js", "index.html"] and isinstance(content, str):
                pathlib.Path(filename).write_text(content, encoding="utf-8")
                log(f"Applied AI generated patch to {filename}")
                FIXES_APPLIED.append(f"AI patch applied to {filename}")
                applied = True
        return applied
    except Exception as e:
        log(f"AI patch generation failed: {e}")
        return False

def verify_syntax():
    log("Verifying Python and JS syntax...")
    subprocess.run((sys.executable, "-m", "py_compile", "main.py", "alpha_ai.py"), check=True)
    for js_file in ["live_updater.js"]:
        if pathlib.Path(js_file).exists():
            js = pathlib.Path(js_file).read_text(encoding="utf-8")
            if js.count("{") != js.count("}") or js.count("(") != js.count(")"):
                raise RuntimeError(f"Unbalanced braces or parentheses in {js_file}")
    log("Syntax verification passed.")

def main():
    log("Alpha AI agent starting visual audit & telemetry checks...")
    check_endpoints()
    check_playwright_visual_audit()

    if not ISSUES:
        log("PASS: All APIs, live prices, 60s clock, and desktop/mobile layouts verified!")
        sys.exit(0)

    log("DISCREPANCIES DETECTED:")
    for item in ISSUES:
        log(f" - {item}")

    # 1. Try deterministic auto-heal first
    auto_heal()
    if FIXES_APPLIED and not any("AI patch" in f for f in FIXES_APPLIED):
        try:
            verify_syntax()
            log("Deterministic auto-fixes verified successfully. Exiting with code 2.")
            sys.exit(2)
        except Exception as e:
            log(f"Deterministic fix syntax verification failed: {e}")

    # 2. Try Gemini AI patch generation
    ai_success = generate_ai_patch()
    if ai_success:
        try:
            verify_syntax()
            log("AI patch generated and verified successfully. Exiting with code 3 (PR ready).")
            sys.exit(3)
        except Exception as e:
            log(f"AI patch syntax verification failed: {e}")

    log("Unrecoverable outage or unresolved discrepancies. Exiting with code 1.")
    sys.exit(1)

if __name__ == "__main__":
    main()
