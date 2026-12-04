"""Rankra AI SEO Agent.

The agent loop:
  1. SENSE   - run opportunity queue refresh (integrations.recompute)
  2. DECIDE  - pick the top N opportunities by impact/effort score
  3. DRAFT   - call LLM to generate a site-specific fix for each
  4. STAGE   - write to approval_queue; never deploy without approved=True
  5. NOTIFY  - send digest via notify.send()

Triggers (all call run()):
  - Scheduler: scheduler.py calls run(trigger='schedule') nightly
  - Threshold: nightly_delta() finds >=40% traffic drop -> run(trigger='threshold', detail=...)
  - Deploy hook: POST /webhook/deploy -> run(trigger='deploy_hook')
  - Manual: POST /console/agent/run -> run(trigger='manual')

The agent NEVER modifies files directly. It calls connector.push() only
after approval_queue.status = 'approved' (an explicit approve_fix call).

Plan entitlements: the Monitor tier stages at most 2 fixes and ships only
via the ZIP fallback; the Agent tier gets 5 fixes and every connector.
The operator seat is unmetered. Restricted evidence is returned, never
silently substituted.
"""
from __future__ import annotations

import asyncio
import json
import os
import re
from urllib.parse import urlsplit

from . import db, integrations, notify, tenancy, tenants
from .config import settings

TRIGGER_KG: tuple = ("schedule", "threshold", "deploy_hook", "manual")

# Plan entitlements (mirror of the pricing table in docs/RANKRA_AI_CONTEXT.md).
# None means "not capped"; a set of connector names means "these only".
PLAN_ENTITLEMENTS = {
    "owner": {"max_fixes": None, "connectors": None},
    "customer": {"max_fixes": 2, "connectors": frozenset({"zip"})},
    "monitor": {"max_fixes": 2, "connectors": frozenset({"zip"})},
    "agent": {"max_fixes": 5, "connectors": None},
}

FIXABLE_OPP_TYPES = {
    "fix_title_meta",
    "add_schema",
    "fix_canonical",
    "promote_to_top5",
}


# ─────────────────────────────────────────── public entry point


def run(
    trigger: str = "manual",
    trigger_detail: str = "",
    max_fixes: int | None = None,
    dry_run: bool = False,
    refresh_crawl: bool = False,
) -> dict:
    """Run one agent cycle. Returns a summary dict. Never raises."""
    if tenancy.current() is not None:
        return {"status": "blocked", "error": "site_bound_execution_required"}
    run_id = _start_run(trigger, trigger_detail)
    try:
        # plan gate first: a closed plan never runs the loop
        owner = tenants.ensure_owner()
        gate = tenants.gate(owner)
        caps = PLAN_ENTITLEMENTS.get(owner.get("plan") or "")
        if gate.get("gate") == "closed":
            result = {"run_id": run_id, "status": "blocked", "reason": gate.get("reason") or gate.get("status")}
            _finish_run(run_id, "failed", {"error": result["reason"]})
            return result
        effective = max(0, max_fixes if max_fixes is not None else default_max_fixes())
        if caps and caps.get("max_fixes") is not None:
            effective = min(effective, caps["max_fixes"])
        crawl_id = None
        if refresh_crawl:
            from . import crawler, site_audit

            crawl = asyncio.run(crawler.crawl_site(settings.site_url))
            crawl_id = crawl["job_id"]
            audit = site_audit.build(export=False)
            if audit["status"] != "measured" or not audit["coverage"]["html_pages"]:
                result = {"status": "failed", "error": "Crawl produced no usable HTML evidence."}
                _finish_run(run_id, result["status"], result)
                return {"run_id": run_id, "crawl_id": crawl_id, **result}

        result = _execute(run_id, effective, dry_run, crawl_id=crawl_id)
        result["run_id"] = run_id
        if crawl_id:
            result["crawl_id"] = crawl_id
            result["audit_report_id"] = audit["report_id"]
        _finish_run(run_id, result["status"], result)
        return result
    except Exception as exc:
        err = f"{type(exc).__name__}: {str(exc)[:300]}"
        _finish_run(run_id, "failed", {"error": err})
        return {"run_id": run_id, "status": "failed", "error": err}


def default_max_fixes() -> int:
    env_supply = os.getenv("RANKRA_AGENT_MAX_FIXES", "")
    try:
        return int(env_supply) if env_supply else 3
    except ValueError:
        return 3


def pending_fixes() -> list[dict]:
    """All fixes awaiting human approval."""
    with db._conn() as conn:
        rows = conn.execute(
            "SELECT * FROM approval_queue WHERE status = 'pending' ORDER BY impact DESC"
        ).fetchall()
    out = []
    for row in rows:
        fix = dict(row)
        fix["fix_payload"] = _json_dict(fix.get("fix_payload"))
        fix["evidence"] = _json_dict(fix.get("evidence"))
        fix["diff_before"] = _json_dict(fix.get("diff_before"))
        fix["diff_after"] = _payload_preview(fix["fix_payload"])
        out.append(fix)
    return out


def approve_fix(fix_id: int, connector: str = "") -> dict:
    """
    Approve one staged fix and ship it via the named connector.
    connector: 'github' | 'wordpress' | 'shopify' | 'webflow' | 'zip'
    If connector is empty, uses the fix's pre-selected connector.
    Returns the ship result.
    Never deploys without this explicit call.
    """
    if tenancy.current() is not None:
        return {"error": "site_bound_delivery_required"}
    with db._conn() as conn:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute(
            "SELECT * FROM approval_queue WHERE id = ? AND status = 'pending'",
            (fix_id,),
        ).fetchone()
        if row is None:
            return {"error": f"fix {fix_id} not found or not pending"}

        chosen = connector or (row["connector"] or "zip")
        plan_allowed, plan_reason = _connector_allowed(chosen)
        if not plan_allowed:
            return {"error": plan_reason, "plan_connector_fallback": "zip"}

        fix = dict(row)
        for field in ("fix_payload", "evidence", "diff_before"):
            fix[field] = _json_dict(fix[field])
        fix["diff_after"] = _payload_preview(fix["fix_payload"])
        if not fix["diff_after"]:
            return {"error": "This draft has no supported change to approve."}
        conn.execute(
            "UPDATE approval_queue SET status='approved', reviewed_at=? WHERE id=?",
            (db.now(), fix_id),
        )

    result = _ship(fix, chosen)
    shipped = result.get("success") is True and not result.get("error")
    with db._conn() as conn:
        conn.execute(
            "UPDATE approval_queue SET status=?, shipped_at=?, ship_result=? WHERE id=?",
            ("shipped" if shipped else "failed", db.now() if shipped else None,
             json.dumps(result, default=str), fix_id),
        )
    return result


_PAYLOAD_FIELDS = {
    "meta_patch": ("title", "meta_description"),
    "canonical_patch": ("canonical",),
    "schema_inject": ("jsonld",),
    "content_brief": ("query", "actions"),
}


def _payload_preview(payload: dict) -> dict:
    return {key: payload[key] for key in _PAYLOAD_FIELDS.get(payload.get("type"), ())
            if payload.get(key)}


def edit_fix(fix_id: int, changes: dict) -> dict:
    """Update the payload used by both the review screen and delivery."""
    with db._conn() as conn:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute(
            "SELECT fix_payload FROM approval_queue WHERE id=? AND status='pending'",
            (fix_id,),
        ).fetchone()
        if row is None:
            return {"error": "Fix not found or no longer pending."}
        payload = _json_dict(row["fix_payload"])
        fields = _PAYLOAD_FIELDS.get(payload.get("type"), ())
        if not changes or any(key not in fields for key in changes):
            return {"error": "Only fields supported by this fix can be edited."}
        for key, value in changes.items():
            if key == "actions":
                valid = isinstance(value, list) and bool(value) and all(
                    isinstance(item, str) and item.strip() for item in value
                )
            else:
                valid = isinstance(value, str) and bool(value.strip())
            if not valid:
                return {"error": f"Invalid value for {key}."}
        payload.update(changes)
        conn.execute(
            "UPDATE approval_queue SET fix_payload=?, diff_after=? WHERE id=?",
            (json.dumps(payload), json.dumps(_payload_preview(payload)), fix_id),
        )
    return {"edited": fix_id}


def skip_fix(fix_id: int, reason: str = "") -> dict:
    with db._conn() as conn:
        changed = conn.execute(
            "UPDATE approval_queue SET status='skipped', reviewed_at=?, ship_result=?"
            " WHERE id=? AND status='pending'",
            (db.now(), json.dumps({"reason": reason}), fix_id),
        ).rowcount
    return {"skipped": fix_id} if changed else {"error": f"fix {fix_id} not found or not pending"}


def run_history(limit: int = 10) -> list[dict]:
    with db._conn() as conn:
        rows = conn.execute(
            "SELECT id, site, trigger, trigger_detail, started_at, finished_at, status,"
            " opportunities_found, fixes_staged, error FROM agent_runs"
            " ORDER BY id DESC LIMIT ?",
            (limit,),
        ).fetchall()
    return [dict(r) for r in rows]


# ─────────────────────────────────────────── internal pipeline


def _execute(run_id: int, max_fixes: int, dry_run: bool, *, crawl_id: str | None = None) -> dict:
    # 1. SENSE
    opps_result = integrations.recompute(persist=True, core_only=True)
    all_opps = opps_result.get("top") or []
    if opps_result.get("status") == "incomplete" and not all_opps:
        return {"status": "failed", "error": "Opportunity refresh returned incomplete evidence."}

    if not all_opps or max_fixes == 0:
        _update_run(run_id, opportunities_found=0, fixes_staged=0)
        return {"run_id": run_id, "status": "no_work", "reason": "queue empty"}

    # 2. DECIDE - sort by impact/effort, deduplicate by target_url
    with db._conn() as conn:
        pending = conn.execute(
            "SELECT target_url, opp_type FROM approval_queue WHERE status IN ('pending', 'approved')"
        ).fetchall()
        observed = None
        if crawl_id:
            observed = {row["url"] for row in conn.execute(
                "SELECT url FROM pages WHERE job_id=? AND status=200 AND title IS NOT NULL"
                " AND (final_url IS NULL OR final_url=url)"
                " AND LOWER(COALESCE(meta_robots, '')) NOT LIKE '%noindex%'",
                (crawl_id,),
            )}
    seen_urls = {_page_url_for(row["opp_type"], row["target_url"]) for row in pending}
    picked: list[dict] = []
    for opp in sorted(
        (_draft_candidate(item) for item in all_opps),
        key=lambda o: (o.get("impact") or 0) / max(o.get("effort") or 1, 0.1),
        reverse=True,
    ):
        if opp.get("type") not in FIXABLE_OPP_TYPES:
            continue
        url = _page_url_for(opp["type"], opp.get("target") or "")
        if url and url not in seen_urls and (observed is None or url in observed):
            seen_urls.add(url)
            picked.append(opp)
        if len(picked) >= max_fixes:
            break

    _update_run(run_id, opportunities_found=len(all_opps))

    if not picked:
        return {"status": "no_work", "reason": "No new draftable opportunities.",
                "opportunities_found": len(all_opps), "fixes_staged": 0}

    # 3. DRAFT + 4. STAGE
    drafted = []
    errors: list[str] = []
    for opp in picked:
        try:
            fix = _generate_fix(opp)
            if not fix:
                continue
            if dry_run or _stage_fix(run_id, opp, fix) is not None:
                drafted.append(opp)
        except Exception as exc:
            # one bad fix must not stop the rest
            errors.append(f"{opp.get('type')}: {type(exc).__name__}: {str(exc)[:120]}")

    staged = len(drafted)
    _update_run(run_id, fixes_staged=0 if dry_run else staged)

    # 5. NOTIFY
    lines = [f"{settings.site_url} | agent run ({staged} fixes staged for approval)"]
    for opp in drafted:
        lines.append(f"  · {opp.get('type')} on {opp.get('target', '?')} (impact {opp.get('impact', 0):.1f})")
    for err in errors:
        lines.append(f"  ! {err}")
    try:
        if staged and not dry_run:
            notify.send("Rankra: fixes ready to review", lines)
    except Exception:
        pass  # notification failure must not fail the run

    result = {
        "run_id": run_id,
        "status": "done",
        "opportunities_found": len(all_opps),
        "fixes_staged": staged,
        "dry_run": dry_run,
        "source_errors": opps_result.get("source_errors", {}),
    }
    if errors:
        result["fix_errors"] = errors
    return result


def _draft_candidate(opp: dict) -> dict:
    """Reuse the metadata draft flow for crawl findings as well as GSC findings."""
    if opp.get("type") != "fix_onpage":
        return opp
    field, _, url = (opp.get("target") or "").partition("|")
    if field not in ("title", "meta") or not url:
        return opp
    return {**opp, "type": "fix_title_meta", "target": url,
            "evidence": {**(opp.get("evidence") or {}), "metadata_field": field}}


def _generate_fix(opp: dict) -> dict | None:
    """
    Call the configured LLM to produce a site-specific, actionable fix
    for this opportunity. Returns a fix dict or None if generation failed.

    The fix dict contains:
      description  - human-readable one-liner
      payload      - machine-actionable data (what to change, where)
      diff_before  - existing content (from crawl cache)
      diff_after   - proposed replacement
      connector    - suggested connector
    """
    opp_type = opp.get("type") or ""
    target = opp.get("target") or ""
    evidence = opp.get("evidence") or {}
    if opp_type not in FIXABLE_OPP_TYPES:
        # the agent drafts code-shaped fixes; queue work like directory
        # submissions stays in the tracker/plan surfaces
        return None

    # Pull existing page content from the crawl cache
    existing = _fetch_page_snapshot(_page_url_for(opp_type, target))

    prompt = _build_fix_prompt(opp_type, target, evidence, existing)
    if not prompt:
        return None

    raw = _call_llm(prompt)
    if not raw:
        return None

    parsed = _parse_fix_response(raw)
    if not parsed:
        return None

    payload = parsed["payload"]
    page_url = _page_url_for(opp_type, target)
    address = urlsplit(page_url)
    site = urlsplit(settings.site_url)
    if address.scheme not in ("http", "https") or not address.hostname or address.hostname.removeprefix("www.") != (site.hostname or "").removeprefix("www."):
        return None
    if not isinstance(payload, dict) or not isinstance(payload.get("type"), str):
        return None
    preview = _payload_preview(payload)
    expected = {"fix_title_meta": "meta_patch", "add_schema": "schema_inject",
                "fix_canonical": "canonical_patch", "promote_to_top5": "content_brief"}
    if not preview or payload["type"] != expected[opp_type]:
        return None
    field = evidence.get("metadata_field")
    if field in ("title", "meta"):
        key = "title" if field == "title" else "meta_description"
        if key not in preview:
            return None
        preview = {key: preview[key]}
    return {
        "description": parsed["description"],
        "payload": {"type": payload["type"], "url": page_url, **preview},
        "diff_before": {key: existing.get("meta_desc" if key == "meta_description" else key)
                        for key in preview if key not in ("query", "actions")},
        "diff_after": preview,
        "connector": "zip",
    }


def _build_fix_prompt(opp_type: str, target: str, evidence: dict, existing: dict) -> str | None:
    """Build the LLM prompt for a specific opportunity type."""
    brand = settings.brand_name
    site = settings.site_url

    base = f"""You are an SEO engineer fixing a specific issue on {site} ({brand}).
Site URL: {target}
Issue type: {opp_type}
Evidence: {json.dumps(evidence, default=str)}
Current page data: {json.dumps(existing, default=str)}

RULES:
- Output ONLY the specific change needed. Never give generic advice.
- Base every recommendation on the evidence provided.
- If evidence is insufficient, output: {{"error": "insufficient_evidence", "reason": "..."}}
- Never invent statistics, rankings, or traffic numbers.
- Keep the fix minimal - change only what is necessary.

"""

    prompts = {
        "fix_title_meta": base + """
Task: Rewrite the title tag and meta description for this page.
- Use the Search Console query if present. Otherwise use the page's observed purpose.
- If evidence names a metadata_field, change only that field.
- Describe the page accurately. Do not add unverified promises.
Output JSON:
{
  "description": "one line summary of what changes",
  "diff_before": {"title": "...", "meta_description": "..."},
  "diff_after": {"title": "...", "meta_description": "..."},
  "connector": "wordpress",
  "payload": {"type": "meta_patch", "url": "...", "title": "...", "meta_description": "..."}
}
""",
        "add_schema": base + """
Task: Generate the missing JSON-LD schema for this page.
Output the complete, valid JSON-LD object (FAQPage, Article, Product, or Organization as appropriate).
Output JSON:
{
  "description": "one line summary",
  "diff_before": {"jsonld": null},
  "diff_after": {"jsonld": "...complete JSON-LD string..."},
  "connector": "github",
  "payload": {"type": "schema_inject", "url": "...", "jsonld": "..."}
}
""",
        "fix_canonical": base + """
Task: Fix the canonical tag for this page.
Output JSON:
{
  "description": "one line summary",
  "diff_before": {"canonical": "..."},
  "diff_after": {"canonical": "..."},
  "connector": "github",
  "payload": {"type": "canonical_patch", "url": "...", "canonical": "..."}
}
""",
        "promote_to_top5": base
        + f"""
Task: Write a specific content improvement plan for this page to push it from position
{evidence.get("position", "?")} to top 5. Focus ONLY on the specific query: {evidence.get("query", "")}
Output JSON:
{{
  "description": "one line summary",
  "diff_before": {{"content_note": "current state"}},
  "diff_after": {{"content_note": "specific changes needed"}},
  "connector": "zip",
  "payload": {{"type": "content_brief", "url": "...", "query": "...", "actions": ["..."]}}
}}
""",
    }

    prompt = prompts.get(opp_type)
    if prompt is None:
        return None
    if not target:
        return None  # no URL to act on - refuse to guess
    return prompt


def _call_llm(prompt: str) -> str | None:
    """Call the configured LLM. Returns raw text or None."""
    provider = (os.getenv("RANKRA_LLM_PROVIDER") or "").strip().lower()
    try:
        if provider == "gemini":
            return _call_gemini(prompt)
        elif provider == "openai":
            return _call_openai(prompt)
        elif provider == "anthropic":
            return _call_anthropic(prompt)
    except Exception:
        return None
    return None


def _call_gemini(prompt: str) -> str | None:
    import httpx

    key = os.getenv("GEMINI_API_KEY")
    if not key:
        return None
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{os.getenv('RANKRA_GEMINI_MODEL', 'gemini-1.5-flash')}:generateContent?key={key}"
    )
    r = httpx.post(
        url,
        json={
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": 0.2},
        },
        timeout=60,
    )
    if r.status_code == 200:
        return r.json()["candidates"][0]["content"]["parts"][0]["text"]
    return None


def _call_openai(prompt: str) -> str | None:
    import httpx

    key = os.getenv("OPENAI_API_KEY")
    if not key:
        return None
    r = httpx.post(
        "https://api.openai.com/v1/chat/completions",
        headers={"Authorization": f"Bearer {key}"},
        json={
            "model": os.getenv("OPENAI_CONTENT_MODEL", "gpt-4o-mini"),
            "messages": [{"role": "user", "content": prompt}],
            "temperature": 0.2,
        },
        timeout=60,
    )
    if r.status_code == 200:
        return r.json()["choices"][0]["message"]["content"]
    return None


def _call_anthropic(prompt: str) -> str | None:
    import httpx

    key = os.getenv("ANTHROPIC_API_KEY")
    if not key:
        return None
    r = httpx.post(
        "https://api.anthropic.com/v1/messages",
        headers={"x-api-key": key, "anthropic-version": "2023-06-01"},
        json={
            "model": os.getenv("ANTHROPIC_MODEL", "claude-3-haiku-20240307"),
            "max_tokens": 1024,
            "messages": [{"role": "user", "content": prompt}],
        },
        timeout=60,
    )
    if r.status_code == 200:
        return r.json()["content"][0]["text"]
    return None


def _parse_fix_response(raw: str) -> dict | None:
    """Extract JSON from LLM response. Returns None if unparseable or error."""
    # strip markdown code fences
    clean = re.sub(r"```(?:json)?", "", raw or "").strip().strip("`")
    # find first { ... } block
    m = re.search(r"\{.*\}", clean, re.DOTALL)
    if not m:
        return None
    try:
        parsed = json.loads(m.group())
    except json.JSONDecodeError:
        return None
    if not isinstance(parsed, dict):
        return None
    if parsed.get("error"):
        return None  # LLM flagged insufficient evidence - skip gracefully
    if not parsed.get("payload") or not parsed.get("description"):
        return None
    return parsed


def _page_url_for(opp_type: str, target: str) -> str:
    """promote_to_top5 targets are 'page [query]' strings from the GSC blend."""
    if opp_type == "promote_to_top5":
        return (target.split("[", 1)[0] or "").strip() or target
    return target


def _fetch_page_snapshot(url: str) -> dict:
    """Fetch the most recent crawl data for a URL from the pages table.

    Returns {} when the URL was never crawled - the LLM prompt then says
    so, instead of inventing current content."""
    with db._conn() as conn:
        row = conn.execute(
            "SELECT url, title, meta_desc, canonical, jsonld, h1, first_text FROM pages"
            " WHERE url = ? OR final_url = ? ORDER BY harvested_at DESC LIMIT 1",
            (url, url),
        ).fetchone()
    if row:
        snap = dict(row)
        snap["snapshot_state"] = "crawled"
        try:
            snap["jsonld"] = json.loads(snap.get("jsonld") or "null")
        except (TypeError, ValueError):
            snap["jsonld"] = None
        return snap
    return {"snapshot_state": "not_crawled", "url": url}


def _stage_fix(run_id: int, opp: dict, fix: dict) -> int | None:
    """Write a draft fix to the approval_queue (status pending). Returns the new row ID."""
    with db._conn() as conn:
        conn.execute("BEGIN IMMEDIATE")
        page_url = fix["payload"]["url"]
        if conn.execute(
            "SELECT 1 FROM approval_queue WHERE target_url=? AND status IN ('pending', 'approved')",
            (page_url,),
        ).fetchone():
            return None
        cur = conn.execute(
            """INSERT INTO approval_queue
               (run_id, opp_type, target_url, impact, effort, evidence,
                fix_description, fix_payload, diff_before, diff_after, connector, created_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                run_id,
                opp.get("type", ""),
                page_url,
                opp.get("impact"),
                opp.get("effort"),
                json.dumps(opp.get("evidence", {}), default=str),
                fix.get("description", ""),
                json.dumps(fix.get("payload", {}), default=str),
                json.dumps(fix.get("diff_before", {}), default=str),
                json.dumps(fix.get("diff_after", {}), default=str),
                fix.get("connector", "zip"),
                db.now(),
            ),
        )
        return cur.lastrowid


def _ship(fix: dict, connector: str) -> dict:
    """Route an approved fix to the correct connector. Returns result dict."""
    try:
        from .connectors import get_connector

        return get_connector(connector).push(fix)
    except Exception as exc:
        return {"error": f"{type(exc).__name__}: {str(exc)[:200]}"}


def _plan_caps() -> dict:
    tenant = tenants.ensure_owner()
    gate = tenants.gate(tenant)
    if gate.get("gate") == "closed":
        return {"blocked": gate.get("reason") or "closed", "plan": tenant.get("plan")}
    return PLAN_ENTITLEMENTS.get(tenant.get("plan") or "customer", PLAN_ENTITLEMENTS["customer"])


def _connector_allowed(connector: str) -> tuple[bool, str]:
    caps = _plan_caps()
    if caps.get("blocked"):
        return False, f"plan_gate_closed: {caps['blocked']}"
    allowed = caps.get("connectors")
    if allowed and connector not in allowed:
        return False, (
            f"connector_not_allowed_on_plan: {connector!r} requires the Agent tier"
            f" (plan allows: {sorted(allowed)})"
        )
    return True, ""


def _start_run(trigger: str, detail: str) -> int:
    with db._conn() as conn:
        cur = conn.execute(
            "INSERT INTO agent_runs(site, trigger, trigger_detail, started_at, status)"
            " VALUES (?,?,?,?,?)",
            (settings.site_url, trigger, detail or "", db.now(), "running"),
        )
        return cur.lastrowid


def _finish_run(run_id: int, status: str, result: dict) -> None:
    with db._conn() as conn:
        conn.execute(
            "UPDATE agent_runs SET status=?, finished_at=?, opportunities_found=?,"
            " fixes_staged=?, error=? WHERE id=?",
            (
                status,
                db.now(),
                result.get("opportunities_found"),
                result.get("fixes_staged"),
                result.get("error"),
                run_id,
            ),
        )


def _update_run(run_id: int, **kwargs) -> None:
    sets = ", ".join(f"{k}=?" for k in kwargs)
    vals = list(kwargs.values()) + [run_id]
    with db._conn() as conn:
        conn.execute(f"UPDATE agent_runs SET {sets} WHERE id=?", vals)


def _json_dict(value) -> dict:
    if isinstance(value, dict):
        return value
    try:
        parsed = json.loads(value or "{}")
        return parsed if isinstance(parsed, dict) else {}
    except (TypeError, ValueError):
        return {}
