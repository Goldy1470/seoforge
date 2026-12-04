"""Autonomous execution engine: one URL in, complete execution out.

Chains every phase of the SEO + AEO + GEO + AAO pipeline:
  Phase 1 - DISCOVER: crawl + GSC pull + PAA expansion
  Phase 2 - DIAGNOSE: 4-engine score (SEO / AEO / GEO / AAO)
  Phase 3 - FIX: generate all code drops (fix_bundle.py)
  Phase 4 - DISTRIBUTE: batch-submit to 75 directories (auto_submit.py)
  Phase 5 - INDEX: push IndexNow + sitemap ping (indexing.py)
  Phase 6 - MONITOR: arm the daily monitoring loop (scheduler.py)

Returns a complete execution report with scores, fixes generated,
submissions attempted, and monitoring schedule.
"""
from __future__ import annotations

import asyncio
import json
import os
import time
from typing import Any
from urllib.parse import urlsplit

from . import aeo, auto_submit, crawler, db, fix_bundle, geo, indexing, integrations, internal_links, onpage, paa, scheduler, technical
from .config import settings


def _safe(fn, default=None, label: str = "") -> tuple[Any, str | None]:
    """Execute fn(), return (result, None) or (default, error_message)."""
    try:
        return fn(), None
    except (Exception, SystemExit) as exc:
        err = f"{label or 'error'}: {type(exc).__name__} - {str(exc)[:200]}"
        return default, err


def discover(site_url: str | None = None) -> dict:
    """Phase 1: Run comprehensive site discovery (crawl)."""
    target = site_url or settings.site_url
    print(f"[autopilot] Phase 1/6: DISCOVER - crawling {target}...", flush=True)

    crawl_res, err = _safe(lambda: asyncio.run(crawler.crawl_site(target)), default=None, label="crawl")
    return {
        "site": target,
        "crawl_summary": crawl_res.get("summary") if isinstance(crawl_res, dict) else {},
        "error": err,
    }


def diagnose(site_url: str | None = None) -> dict:
    """Phase 2: Calculate 4-Engine scores (SEO, AEO, GEO, AAO)."""
    target = site_url or settings.site_url
    if urlsplit(target).netloc.lower() != urlsplit(settings.site_url).netloc.lower():
        return {"site": target, "overall_score": None, "status": "incomplete", "scores": {},
                "critical_issues": ["This site has no isolated audit context. Configure its site URL and database before auditing."],
                "errors": {"site": "requested site differs from configured evidence store"}, "funnel_stages": {}}
    print(f"[autopilot] Phase 2/6: DIAGNOSE - scoring SEO, AEO, GEO, AAO...", flush=True)

    results, errors = {}, {}
    for name, fn in {
        "onpage": lambda: onpage.audit(limit_rows=100),
        "technical": technical.report,
        "links": internal_links.build_report,
        "funnel": aeo.funnel_audit,
    }.items():
        result, error = _safe(fn, default={}, label=name)
        results[name] = result if isinstance(result, dict) else {}
        if error:
            errors[name] = error

    op = results["onpage"]
    pages = op.get("pages_audited", 0)
    # findings contains every page with warnings; worst_pages is only a top-ten preview.
    affected = len({f["url"] for f in op.get("findings", [])
                    if any(x.get("level") == "warn" for x in f.get("findings", []))})
    onpage_score = round(100 * max(0, 1 - affected / pages)) if pages else None
    tech = results["technical"]
    technical_parts = []
    for rule, count_key, issues_key in (
        ("rule_1_structure", "important_checked", "beyond_limit"),
        ("rule_2_crawlability", "pages_checked", "js_shells"),
        ("rule_4_speed", "pages_checked", "heavy_pages"),
        ("rule_5_mobile", "pages_checked", "missing_viewport"),
    ):
        data = tech.get(rule, {})
        checked = data.get(count_key, 0) - data.get("pre_v07_rows", 0)
        if checked > 0:
            technical_parts.append(100 * max(0, 1 - len(data.get(issues_key, [])) / checked))
    tech_score = round(sum(technical_parts) / len(technical_parts)) if technical_parts else None
    links = results["links"]
    link_pages = links.get("pages", 0)
    links_score = round(100 * max(0, 1 - len(links.get("orphans", [])) / link_pages)) if link_pages else None
    components = [(onpage_score, .4), (tech_score, .35), (links_score, .25)]
    seo_score = round(sum(v * w for v, w in components)) if all(v is not None for v, _ in components) else None

    stages = results["funnel"].get("stages", {})
    def stage_score(name):
        stage = stages.get(name, {})
        # Zero without observations is unknown, rather than a measured failure.
        if name == "cited" and stage.get("cited_ratio_pct") is None:
            return None
        if name == "recommended" and stage.get("best_rank_seen") is None and not stage.get("ai_directories_live"):
            return None
        if name in ("answered", "chosen") and not stage.get("checks"):
            return None
        value = stage.get("score")
        return max(0, min(100, round(value))) if isinstance(value, (int, float)) else None

    def average(names):
        values = [stage_score(name) for name in names]
        return round(sum(values) / len(values)) if all(v is not None for v in values) else None

    scores = {}
    for name, score, weight, label in (
        ("seo", seo_score, 30, "Search Engine Optimization"),
        ("aeo", average(["found", "answered"]), 25, "Answer Engine Optimization"),
        ("geo", average(["cited", "recommended"]), 25, "Generative Engine Optimization"),
        ("aao", average(["chosen"]), 20, "Assistive Agent Optimization"),
    ):
        scores[name] = {"score": score, "weight": f"{weight}%", "label": label,
                        "status": "measured" if score is not None else "incomplete"}
    complete = all(row["score"] is not None for row in scores.values())
    overall = round(sum(row["score"] * int(row["weight"][:-1]) / 100 for row in scores.values())) if complete else None
    return {
        "site": target, "overall_score": overall,
        "status": "measured" if complete else "incomplete",
        "scores": scores, "errors": errors,
        "coverage": {name: row["status"] for name, row in scores.items()},
        "critical_issues": [f"{row['label']}: insufficient evidence" for row in scores.values() if row["score"] is None],
        "funnel_stages": stages,
    }


def fix(site_url: str | None = None) -> dict:
    """Phase 3: Generate the complete downloadable fix bundle."""
    print(f"[autopilot] Phase 3/6: FIX - generating schemas, llms.txt, and code bundle...", flush=True)
    zip_path, err = _safe(lambda: fix_bundle.generate(), default=None, label="fix_bundle")
    return {
        "bundle_zip_path": zip_path,
        "status": "ready" if zip_path else "failed",
        "error": err,
    }


def distribute(skip_browser: bool = True) -> dict:
    """Phase 4: Submit to 75 directories."""
    print(f"[autopilot] Phase 4/6: DISTRIBUTE - backlink directory execution...", flush=True)
    if skip_browser:
        status_info = auto_submit.submit_status()
        return {
            "mode": "plan_only",
            "message": "Browser submission paused (skip_browser=True). Ready for batch execution.",
            "directory_overview": status_info,
        }

    batch_res = auto_submit.batch_submit(max_per_session=5, pause_seconds=10)
    return {
        "mode": "executed",
        "batch_results": batch_res,
    }


def index_push() -> dict:
    """Phase 5: Push updated URLs via IndexNow and ping sitemaps."""
    print(f"[autopilot] Phase 5/6: INDEX - notifying search engines (IndexNow + sitemap)...", flush=True)

    urls = []
    with db._conn() as conn:
        rows = conn.execute("SELECT url FROM pages WHERE status=200 LIMIT 20").fetchall()
        urls = [r["url"] for r in rows if r["url"]]

    idx_res, err1 = _safe(lambda: indexing.indexnow_submit(urls, key=os.getenv("SEOFORGE_INDEXNOW_KEY") or None), default=None, label="indexnow")
    ping_res, err2 = _safe(lambda: indexing.ping_sitemap(), default=None, label="sitemap_ping")

    return {
        "urls_attempted": len(urls),
        "urls_submitted": (idx_res or {}).get("submitted", 0),
        "status": (idx_res or {}).get("status", "failed"),
        "indexnow": idx_res,
        "sitemap_ping": ping_res,
        "errors": [e for e in (err1, err2) if e],
    }


def arm_monitoring() -> dict:
    """Phase 6: Ensure scheduler jobs are armed for 24/7 background monitoring."""
    print(f"[autopilot] Phase 6/6: MONITOR - arming daily scheduler & alerts...", flush=True)
    scheduler.ensure_defaults()
    jobs = scheduler.list_schedule()
    return {
        "status": "configured",
        "runtime_verified": False,
        "next": "Run the scheduler daemon or an external scheduled tick to execute these jobs.",
        "active_jobs": sum(bool(job.get("enabled")) for job in jobs),
        "schedule": jobs,
        "slack_alert_ready": bool(scheduler.notify.os.getenv("SLACK_WEBHOOK_URL")),
    }


def run(
    site_url: str | None = None,
    skip_browser: bool = True,
    phases: list[str] | None = None,
) -> dict:
    """Master entry point: executes the complete end-to-end autopilot pipeline."""
    target = site_url or settings.site_url
    if urlsplit(target).netloc.lower() != urlsplit(settings.site_url).netloc.lower():
        raise ValueError("Configure a separate site URL and evidence database before running another site")
    phase_order = ("discover", "diagnose", "fix", "distribute", "index", "monitor")
    requested = phase_order if phases is None else phases
    unknown = set(requested) - set(phase_order)
    if unknown:
        raise ValueError(f"Unknown autopilot phases: {sorted(unknown)}")
    active_phases = [phase for phase in phase_order if phase in requested]
    started = time.monotonic()
    report = {"site": target, "started_at": db.now(), "phases_requested": active_phases,
              "timing": {}, "phase_status": {}}
    actions = {"discover": lambda: discover(target), "diagnose": lambda: diagnose(target),
               "fix": lambda: fix(target), "distribute": lambda: distribute(skip_browser),
               "index": index_push, "monitor": arm_monitoring}
    crawl_failed = False
    for phase in active_phases:
        phase_started = time.monotonic()
        if crawl_failed and phase != "monitor":
            result = {"status": "skipped", "error": "Current crawl failed; downstream work requires fresh evidence"}
        else:
            result, error = _safe(actions[phase], default={}, label=phase)
            if error:
                result = {"status": "failed", "error": error}
        if not isinstance(result, dict):
            result = {"status": "failed", "error": "phase returned no structured result"}
        if phase == "discover":
            crawl_failed = bool(result.get("error"))
        state = result.get("status")
        if result.get("error") and state not in ("skipped", "not_configured"):
            state = "failed"
        if state is None:
            state = "plan_only" if result.get("mode") == "plan_only" else "done"
        report[phase] = result
        report["phase_status"][phase] = state
        report["timing"][phase] = round(time.monotonic() - phase_started, 2)
        if phase == "diagnose" and not crawl_failed:
            queue, error = _safe(lambda: integrations.recompute(include_volume=False), default={}, label="queue")
            report["queue"] = queue
            if isinstance(queue, dict) and queue.get("status") == "incomplete":
                report["phase_status"]["queue"] = "incomplete"
            if error:
                report["queue"] = {"status": "failed", "error": error}
                report["phase_status"]["queue"] = "failed"
    unresolved = {"failed", "incomplete", "skipped", "not_configured", "manual_required", "plan_only", "configured"}
    report["status"] = "incomplete" if not active_phases or any(state in unresolved for state in report["phase_status"].values()) else "done"
    report["total_time_seconds"] = round(time.monotonic() - started, 2)
    report["report_id"] = db.save_report("autopilot_execution", report)
    return report
