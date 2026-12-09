import warnings
warnings.filterwarnings("ignore", message="urllib3 v2 only supports OpenSSL")

import json
import time
from datetime import datetime
import feedparser
import requests

POLYMARKET_EVENTS_URL = "".join(["https://", "gamma-api.", "polymarket.com", "/events"])
FED_MONETARY_RSS_URL = "".join(["https://", "www.federalreserve.gov", "/feeds/press_monetary.xml"])

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) FOMCMonitor/1.0",
    "Accept": "application/json"
}

def fetch_fomc_odds(query="Fed Decision"):
    """Fetches active Fed decision markets and implied probabilities from Polymarket Gamma API."""
    params = {
        "active": "true",
        "closed": "false",
        "limit": 25,
        "tag_slug": "fed-rates"
    }
    response = requests.get(POLYMARKET_EVENTS_URL, params=params, headers=HEADERS, timeout=10)
    response.raise_for_status()
    events = response.json()

    results = []
    for event in events:
        if query.lower() in event.get("title", "").lower():
            markets_data = []
            for market in event.get("markets", []):
                outcomes = json.loads(market.get("outcomes", "[]"))
                prices = json.loads(market.get("outcomePrices", "[]"))
                if len(outcomes) >= 1 and len(prices) >= 1:
                    yes_prob = round(float(prices[0]) * 100, 2)
                    markets_data.append({
                        "outcome": market.get("groupItemTitle") or market.get("question"),
                        "probability_pct": yes_prob,
                        "volume": round(float(market.get("volume", 0)), 2)
                    })
            markets_data.sort(key=lambda x: x["probability_pct"], reverse=True)
            results.append({
                "event": event.get("title"),
                "slug": event.get("slug"),
                "outcomes": markets_data
            })
    return results

def check_fed_rss(seen_links):
    """Checks the Federal Reserve Monetary Policy RSS feed for new releases."""
    feed = feedparser.parse(FED_MONETARY_RSS_URL, agent=HEADERS["User-Agent"])
    new_releases = []
    for entry in feed.entries:
        if entry.link not in seen_links:
            seen_links.add(entry.link)
            new_releases.append({
                "title": entry.title,
                "published": entry.get("published", ""),
                "link": entry.link
            })
    return new_releases

def stream_fomc_dashboard(poll_interval=15):
    """Continuously streams FOMC odds and official Fed releases."""
    seen_links = set()
    initial_feed = feedparser.parse(FED_MONETARY_RSS_URL, agent=HEADERS["User-Agent"])
    for entry in initial_feed.entries:
        seen_links.add(entry.link)

    print(f"[{datetime.now().strftime('%H:%M:%S')}] Starting FOMC Monitor Stream (Seeded {len(seen_links)} Fed RSS items)...")
    while True:
        try:
            releases = check_fed_rss(seen_links)
            for rel in releases:
                print(f"\n🚨 NEW FED RELEASE: {rel['title']} ({rel['published']})\n   URL: {rel['link']}\n")

            fomc_events = fetch_fomc_odds("Fed Decision")
            timestamp = datetime.now().strftime("%H:%M:%S")
            print(f"--- [{timestamp}] Live FOMC Market Odds ---")
            if not fomc_events:
                print("  No matching active 'Fed Decision' events found.")
            for ev in fomc_events[:2]:
                print(f"Meeting: {ev['event']}")
                for m in ev["outcomes"]:
                    if m["probability_pct"] > 0.1:
                        print(f"  • {m['outcome']}: {m['probability_pct']}%")

        except requests.RequestException as e:
            print(f"[Network Error] {e}")
        except Exception as e:
            print(f"[Parse Error] {e}")

        time.sleep(poll_interval)

if __name__ == "__main__":
    stream_fomc_dashboard(poll_interval=15)
