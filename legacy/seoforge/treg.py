"""Capped, attributed treg research for the Rankra operator pilot."""
from __future__ import annotations

import os
import uuid
from decimal import Decimal
import httpx

from . import db, tenancy
from .research_reports import _export

BASE = "https://treg.to"
AI_VOLUME_TOOL = "dataforseo.x.ai-optimization-ai-keyword-data-keywords-search-volume-live"


def research(keyword: str, *, ai_volume: bool = False) -> dict:
    keyword = keyword.strip()
    if not keyword or len(keyword) > 250:
        raise ValueError("Use one keyword between 1 and 250 characters")
    if tenancy.current() is not None:
        raise ValueError("Site-bound research is required for customer execution")
    token = os.getenv("TREG_TOKEN", "")
    if not token:
        raise ValueError("TREG_TOKEN is not configured")
    tool = AI_VOLUME_TOOL if ai_volume else "treg.google.serp.organic"
    body = ([{"keywords": [keyword], "location_code": 2840, "language_code": "en"}]
            if ai_volume else {"q": keyword, "country": "us", "language": "en", "limit": 10})
    request_id = uuid.uuid4().hex
    headers = {
        "X-Treg-Token": token,
        "X-Treg-Org": os.getenv("TREG_ORG", ""),
        "X-Treg-Meta": "customer=owner, feature=rankra-research",
        "X-Treg-Route-Max-Cost": "0.02",
        "Idempotency-Key": request_id,
    }
    started = db.now()
    try:
        with httpx.Client(timeout=90) as client:
            response = client.post(f"{BASE}/call/{tool}", headers=headers, json=body)
    except httpx.HTTPError:
        db.save_report("treg_request", {"status": "unconfirmed", "request_id": request_id,
                                      "tool": tool, "requested_at": started})
        raise RuntimeError("Research request was interrupted; check its receipt before retrying") from None
    raw_cost = response.headers.get("X-Treg-Cost-Micro")
    cost = int(raw_cost) if raw_cost and raw_cost.isdigit() else None
    receipt = {
        "source": "treg", "tool": tool, "request_id": request_id,
        "call_id": response.headers.get("X-Treg-Call-Id"),
        "charged_micro": cost,
        "charged_usd": str(Decimal(cost) / 1_000_000) if cost is not None else None,
        "served_by": response.headers.get("X-Treg-Served-By"),
        "http_status": response.status_code, "requested_at": started, "completed_at": db.now(),
    }
    db.save_report("treg_request", receipt)
    if not response.is_success or response.status_code == 202:
        raise RuntimeError(f"Research unavailable (HTTP {response.status_code}); receipt recorded")
    try:
        payload = response.json()
    except ValueError:
        raise RuntimeError("Research response was not valid JSON; receipt recorded") from None
    if not isinstance(payload, dict):
        raise RuntimeError("Research response has an unsupported shape; receipt recorded")
    if ai_volume:
        from .keywords import _task_results
        results = _task_results(payload)
        rows = [item for result in results for item in result.get("items", [])]
    else:
        output = payload.get("output") or {}
        rows = output.get("results") if isinstance(output, dict) else None
        if not isinstance(rows, list):
            raise RuntimeError("SERP response is missing its results; receipt recorded")
    if any(not isinstance(row, dict) for row in rows):
        raise RuntimeError("Research returned invalid result rows; receipt recorded")
    report = {
        **receipt, "report_version": 1, "keyword": keyword, "rows": rows,
        "status": "measured" if rows else "no_results",
        "limitations": ["One US English observation. Provider estimates vary by coverage and time.",
                       "AI keyword demand is separate from observed brand mentions or citations."],
    }
    return _export(report, "treg_research")
