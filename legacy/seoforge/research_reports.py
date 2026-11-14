"""Market-specific research exports and provider-backed competitor-domain gaps."""
from __future__ import annotations
import csv
import json
import re
import uuid
from pathlib import Path
from urllib.parse import urlsplit
from . import db, keywords
from .config import settings


def intent_candidate(keyword: str) -> dict:
    for pattern, intent in ((r"\b(buy|order|pricing|price|coupon)\b", "transactional"),
                            (r"\b(best|compare|vs|alternatives|review)\b", "commercial"),
                            (r"\b(how|what|why|tutorial|guide)\b", "informational")):
        match = re.search(pattern, keyword.lower())
        if match:
            return {"value": intent, "method": "keyword_token_heuristic", "evidence": match.group(), "confidence": "low"}
    return {"value": None, "method": "not_measured", "evidence": None, "confidence": None}


def _export(report: dict, stem: str) -> dict:
    output = Path(settings.exports_dir)
    output.mkdir(parents=True, exist_ok=True)
    prefix = output / (stem + "_" + uuid.uuid4().hex[:12])
    report["exports"] = {"json": str(prefix.with_suffix(".json")), "csv": str(prefix.with_suffix(".csv"))}
    report["report_id"] = db.save_report(stem, report)
    prefix.with_suffix(".json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    rows = report["rows"]
    fields = list(dict.fromkeys(key for row in rows for key in row)) or ["keyword"]
    with prefix.with_suffix(".csv").open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        for row in rows:
            values = {key: json.dumps(value, ensure_ascii=False) if isinstance(value, (list, dict)) else value for key, value in row.items()}
            writer.writerow({key: "'" + str(value) if isinstance(value, str) and value.startswith(("=", "+", "-", "@")) else value for key, value in values.items()})
    return report


async def keyword_report(seed: str, location: int = 2840, language: str = "en") -> dict:
    started = db.now()
    items = await keywords.keyword_suggestions(seed, location, language=language)
    rows = [{**item, "intent_candidate": intent_candidate(item["keyword"])} for item in items]
    report = {"report_version": 1, "status": "measured" if rows else "no_results",
              "source": "dataforseo", "endpoint": "/dataforseo_labs/google/keyword_ideas/live",
              "request": {"seed": seed, "location_code": location, "language_code": language, "search_engine": "google", "device_scope": "provider_keyword_database"},
              "requested_at": started, "completed_at": db.now(), "rows": rows,
              "coverage": {"returned_keywords": len(rows), "organic_difficulty_available": sum(row.get("difficulty") is not None for row in rows)},
              "metric_definitions": {"difficulty": "DataForSEO organic difficulty; not Semrush KD", "competition": "Paid search competition; not organic difficulty", "monthly_trend": "Latest three consecutive months versus preceding three; unavailable if dates/values are incomplete", "intent_candidate": "Low-confidence token heuristic, not a measured SERP intent"},
              "limitations": ["Provider database estimates are not first-party traffic or Semrush metrics.", "Keyword-market data is not a device-specific SERP observation."]}
    return _export(report, "keyword_research")


def _domain(value: str) -> str:
    host = urlsplit(value if "://" in value else "https://" + value).hostname or ""
    host = host.lower().removeprefix("www.")
    if not re.fullmatch(r"[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}", host):
        raise ValueError("A valid domain is required")
    return host


async def domain_gap(own_domain: str, competitor_domain: str, location: int = 2840, language: str = "en", limit: int = 100) -> dict:
    own, competitor = _domain(own_domain), _domain(competitor_domain)
    if own == competitor or not isinstance(limit, int) or isinstance(limit, bool) or not 1 <= limit <= 1000:
        raise ValueError("Different domains and a limit from 1 to 1000 are required")
    if not isinstance(location, int) or isinstance(location, bool) or location <= 0 or not language.strip():
        raise ValueError("A positive location code and language are required")
    payload = {"target1": competitor, "target2": own, "intersections": False, "item_types": ["organic"],
               "location_code": location, "language_code": language, "limit": limit}
    started = db.now()
    async with keywords._dfs_client() as client:
        response = await client.post("/dataforseo_labs/google/domain_intersection/live", json=[payload])
        response.raise_for_status()
        data = response.json()
    results = keywords._task_results(data)
    rows = []
    for item in keywords._items(data):
        keyword = item.get("keyword_data") or {}
        info = keyword.get("keyword_info") or {}
        serp = item.get("first_domain_serp_element") or {}
        if not keyword.get("keyword"):
            raise keywords.ProviderResponseError("Domain gap item lacks keyword evidence")
        rows.append({"keyword": keyword["keyword"], "volume": info.get("search_volume"), "cpc": info.get("cpc"),
                     "difficulty": (keyword.get("keyword_properties") or {}).get("keyword_difficulty"),
                     "competitor_position": serp.get("rank_group"), "competitor_url": serp.get("url"),
                     "own_position": None, "own_state": "not_present_in_provider_intersection_dataset"})
    total = results[0].get("total_count") if results else None
    report = {"report_version": 1, "status": "measured" if rows else "no_results", "source": "dataforseo",
              "endpoint": "/dataforseo_labs/google/domain_intersection/live", "request": payload,
              "requested_at": started, "completed_at": db.now(), "rows": rows,
              "coverage": {"returned": len(rows), "total_provider_matches": total, "truncated": total > len(rows) if isinstance(total, int) else None},
              "provider_task_ids": [task.get("id") for task in data["tasks"]], "reported_cost_usd": data.get("cost"),
              "limitations": ["Database-derived gaps depend on provider coverage and refresh times; absence is not proof a domain never ranks.", "Organic results only; no paid results, clickstream surcharge or follow-up requests are enabled."]}
    return _export(report, "domain_keyword_gap")
