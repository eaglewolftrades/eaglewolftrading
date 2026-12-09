# Eagle Wolf Institutional Strategy Command Center
- **Production URL:** `https://onrender.com` (auto-deploys on push to `main`; wait 60s for Render build).
- **Architecture:**
  - `main.py`: FastAPI backend serving `/`, `/fomc`, `/live_updater.js`, `/api/telemetry` (CoinGecko + Kraken + Coinbase + Jupiter fallbacks), `/api/catalysts` (Alternative.me F&G + Fed/CoinDesk RSS), and `Cache-Control: no-store` middleware.
  - `index.html` & `live_updater.js`: Live EST/UTC ticking clock with 60s countdown (`#ew-live-clock`), top live/offline pill (`#ew-live-status-pill`), Section 2 live/offline pill (`#sec2-live-pill`), red `OFFLINE` fallbacks, and vertical-only responsive layout.
  - `monitor_bot.py` & `ai_pr_healer.py` & `.github/workflows/watchdog.yml`: 15-minute Playwright desktop+mobile visual watchdog and automated GitHub PR healer (`gemini-3.5-flash-lite`).
- **Guardrails:** Never leave stale Dec 4-6 dates or hardcoded prices; maintain vertical-only scrolling; validate syntax with `.venv/bin/python -m py_compile main.py` before committing.
