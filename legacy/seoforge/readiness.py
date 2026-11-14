"""Offline configuration inventory. Configured never implies live verification."""
from __future__ import annotations

import os
from pathlib import Path
from .config import settings


def report() -> dict:
    dfs = bool(settings.dataforseo_login and settings.dataforseo_password)
    tracker = bool(settings.serp_tracker_api_key and settings.serp_tracker_provider != "never")
    gsc = bool(settings.gsc_property and Path(settings.db_path).with_name("gsc_token.json").is_file())
    rows = []
    def add(key, name, configured, mode, action):
        rows.append({"id": key, "name": name, "status": "configured" if configured else "setup_required",
                     "mode": mode, "live_verified": False, "next_action": action})
    add("suite", "Search performance and keyword research", dfs and gsc, "gsc_and_dataforseo",
        "Connect GSC and DataForSEO, refresh real performance and keyword evidence.")
    add("crawler", "Technical site crawler", True, "local_engine", "Run crawl on the customer site.")
    add("ai_visibility", "AI visibility", bool(os.getenv("OPENAI_API_KEY")), "scripted_model_response",
        "Run citation checks; API responses are samples, not consumer-app visibility proof.")
    add("paa", "Question research", dfs, "provider_backed",
        "Expand buying questions using a configured provider.")
    add("schema", "Structured data", True, "local_generator", "Generate schemas using verified customer facts.")
    add("ranks", "Rank tracking", tracker, "scheduled_serp_provider",
        "Configure the position tracker provider, add keywords and run a refresh.")
    add("indexnow", "IndexNow", bool(os.getenv("SEOFORGE_INDEXNOW_KEY")), "key_file_required",
        "Publish the IndexNow key file and set SEOFORGE_INDEXNOW_KEY.")
    add("directories", "Directory workflow", True, "tracker_and_confirmed_submission",
        "Track suitable directories; confirm external submissions.")
    add("bot_logs", "AI bot monitoring", False, "customer_log_sender_required",
        "Connect and verify a customer log sender; configuration alone cannot prove ingestion.")
    add("agent", "AI SEO Agent",
        bool(settings.rankra_llm_provider and (
            os.getenv("GEMINI_API_KEY") or os.getenv("OPENAI_API_KEY") or os.getenv("ANTHROPIC_API_KEY")
        )),
        "llm_backed",
        "Set RANKRA_LLM_PROVIDER and the matching API key to enable autonomous fix generation.")
    add("connectors", "Site connectors",
        bool(settings.github_token or settings.wp_api_url),
        "github_or_wordpress",
        "Set GITHUB_TOKEN+GITHUB_REPO for GitHub PRs, or WP_API_URL+credentials for WordPress patches.")
    return {"site": settings.site_url, "capabilities": rows, "configured": sum(r["status"] == "configured" for r in rows),
            "total": len(rows), "live_verified": 0,
            "note": "Offline inventory only. No provider calls, credentials, or customer log contents are returned."}
