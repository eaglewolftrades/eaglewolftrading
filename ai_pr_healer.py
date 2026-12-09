import json
import os
import pathlib
import subprocess
import sys
import requests

D, S = chr(46), chr(47)
GEMINI_BASE = "https:" + S + S + "generativelanguage" + D + "googleapis" + D + "com" + S + "v1beta" + S + "models" + S + "gemini-3.5-flash-lite:generateContent"

def generate_ai_patch(issues_text: str) -> bool:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        print("GEMINI_API_KEY not set — skipping AI PR generation.")
        return False

    main_code = pathlib.Path("main.py").read_text(encoding="utf-8") if pathlib.Path("main.py").exists() else ""
    js_code = pathlib.Path("live_updater.js").read_text(encoding="utf-8") if pathlib.Path("live_updater.js").exists() else ""

    prompt = (
        "You are an autonomous site reliability engineer for Eagle Wolf Trading.\n"
        "The Playwright visual watchdog detected these live discrepancies on the site:\n"
        f"{issues_text}\n\n"
        "Return ONLY valid JSON with optional keys 'main.py' and 'live_updater.js' containing the complete fixed file contents. "
        "Only include a file key if that file needs changes. Do not wrap in markdown fences.\n\n"
        f"=== main.py ===\n{main_code}\n\n=== live_updater.js ===\n{js_code}"
    )

    resp = requests.post(
        GEMINI_BASE,
        params={"key": api_key},
        json={"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1}},
        timeout=45,
    )
    resp.raise_for_status()
    raw_text = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
    patches = json.loads(raw_text)
