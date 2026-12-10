import json, os, pathlib, subprocess, sys, time
from datetime import datetime, timezone
import requests
from alpha_ai import SITE_URL, ISSUES, FIXES, check_endpoints, check_visual_dom, deterministic_heal

D, S = chr(46), chr(47)
OR_URL = "https:" + S + S + "openrouter" + D + "ai" + S + "api" + S + "v1" + S + "chat" + S + "completions"
MODEL = os.environ.get("ALPHA_AI_MODEL", "qwen/qwen-2.5-coder-32b-instruct")

def cloud_code_repair(report: str) -> bool:
    key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if not key:
        print("[Alpha AI Cloud Robot] OPENROUTER_API_KEY not set — skipping LLM repair.")
        return False
    m_code = pathlib.Path("main.py").read_text(encoding="utf-8")
    j_code = pathlib.Path("live_updater.js").read_text(encoding="utf-8")
    prompt = f"Fix these live site issues on {SITE_URL}:\n{report}\nReturn ONLY valid JSON with optional keys 'main.py' and 'live_updater.js' containing full fixed file contents."
    try:
        r = requests.post(
            OR_URL,
            headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
            json={
                "model": MODEL,
                "temperature": 0.1,
                "response_format": {"type": "json_object"},
                "messages": [
                    {"role": "system", "content": f"=== main.py ===\n{m_code}\n=== live_updater.js ===\n{j_code}"},
                    {"role": "user", "content": prompt},
                ],
            },
            timeout=60,
        )
        r.raise_for_status()
        patches = json.loads(r.json()["choices"][0]["message"]["content"])
    except Exception as e:
        print(f"[Alpha AI Cloud Robot] OpenRouter repair error: {e}")
        return False
