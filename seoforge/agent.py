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

import json
import os
import re

from . import db, integrations, notify, tenants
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
) -> dict:
    """Run one agent cycle. Returns a summary dict. Never raises."""
    started = db.now()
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
        effective = max_fixes if max_fixes is not None else default_max_fixes()
        if caps and caps.get("max_fixes") is not None:
            effective = min(effective, caps["max_fixes"])
        result = _execute(run_id, effective, dry_run)
        result["run_id"] = run_id
        _finish_run(run_id, "done" if result.get("status") != "no_work" else "no_work", result)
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
        fix["diff_after"] = _json_dict(fix.get("diff_after"))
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
    with db._conn() as conn:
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
    fix["fix_payload"] = _json_dict(fix.get("fix_payload"))
    fix["evidence"] = _json_dict(fix.get("evidence"))
    fix["diff_before"] = _json_dict(fix.get("diff_before"))
    fix["diff_after"] = _json_dict(fix.get("diff_after"))

    result = _ship(fix, chosen)

    shipped = not result.get("error")
    with db._conn() as conn:
        conn.execute(
            "UPDATE approval_queue SET status=?, reviewed_at=?, shipped_at=?, ship_result=? WHERE id=?",
            (
                "shipped" if shipped else "failed",
                db.now(),
                db.now(),
                json.dumps(result, default=str),
                fix_id,
            ),
        )
    return result


def skip_fix(fix_id: int, reason: str = "") -> dict:
    with db._conn() as conn:
        row = conn.execute(
            "SELECT id, status FROM approval_queue WHERE id = ?", (fix_id,)
        ).fetchone()
        if row is None:
            return {"error": f"fix {fix_id} not found"}
        if row["status"] != "pending":
            return {"error": f"fix {fix_id} is {row['status']}, only pending fixes can be skipped"}
        conn.execute(
            "UPDATE approval_queue SET status='skipped', reviewed_at=?, ship_result=? WHERE id=?",
            (db.now(), json.dumps({"reason": reason}), fix_id),
        )
    return {"skipped": fix_id}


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


def _execute(run_id: int, max_fixes: int, dry_run: bool) -> dict:
    # 1. SENSE
    opps_result = integrations.recompute(persist=True)
    all_opps = (opps_result.get("top") or [])[: max_fixes * 3]  # pull more, filter to best

    if not all_opps:
        _update_run(run_id, opportunities_found=0, fixes_staged=0)
        return {"run_id": run_id, "status": "no_work", "reason": "queue empty"}

    # 2. DECIDE - sort by impact/effort, deduplicate by target_url
    seen_urls: set[str] = set()
    picked: list[dict] = []
    for opp in sorted(
        all_opps,
        key=lambda o: (o.get("impact") or 0) / max(o.get("effort") or 1, 0.1),
        reverse=True,
    ):
        url = opp.get("target") or ""
        if url and url not in seen_urls:
            seen_urls.add(url)
            picked.append(opp)
        if len(picked) >= max_fixes:
            break

    _update_run(run_id, opportunities_found=len(all_opps))

    # 3. DRAFT + 4. STAGE
    staged = 0
    errors: list[str] = []
    for opp in picked:
        try:
            fix = _generate_fix(opp)
            if not fix:
                continue
            if not dry_run:
                _stage_fix(run_id, opp, fix)
            staged += 1
        except Exception as exc:
            # one bad fix must not stop the rest
            errors.append(f"{opp.get('type')}: {type(exc).__name__}: {str(exc)[:120]}")

    _update_run(run_id, fixes_staged=staged)

    # 5. NOTIFY
    lines = [f"{settings.site_url} | agent run ({staged} fixes staged for approval)"]
    for opp in picked[:staged]:
        lines.append(f"  · {opp.get('type')} on {opp.get('target', '?')} (impact {opp.get('impact', 0):.1f})")
    for err in errors:
        lines.append(f"  ! {err}")
    try:
        notify.send("Rankra: fixes ready to review", lines)
    except Exception:
        pass  # notification failure must not fail the run

    result = {
        "run_id": run_id,
        "status": "done",
        "opportunities_found": len(all_opps),
        "fixes_staged": staged,
        "dry_run": dry_run,
    }
    if errors:
        result["fix_errors"] = errors
    return result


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

    return {
        "description": parsed.get("description", ""),
        "payload": parsed.get("payload") or {},
        "diff_before": parsed.get("diff_before") or {},
        "diff_after": parsed.get("diff_after") or {},
        "connector": parsed.get("connector") or "zip",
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
- Title: 50-60 chars, lead with the primary keyword from evidence['query']
- Meta: 140-155 chars, include a clear value proposition and CTA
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
            "SELECT url, title, meta_desc, canonical, jsonld, h1 FROM pages"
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


def _stage_fix(run_id: int, opp: dict, fix: dict) -> int:
    """Write a draft fix to the approval_queue (status pending). Returns the new row ID."""
    with db._conn() as conn:
        cur = conn.execute(
            """INSERT INTO approval_queue
               (run_id, opp_type, target_url, impact, effort, evidence,
                fix_description, fix_payload, diff_before, diff_after, connector, created_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                run_id,
                opp.get("type", ""),
                opp.get("target", ""),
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
