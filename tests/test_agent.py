"""The agent loop: sense -> decide -> draft -> stage -> (human-only) ship.

Every test is offline: the LLM is monkeypatched, no connector ever ships,
and the only writes land in the test's isolated SQLite stores.
"""
from __future__ import annotations

import json

from seoforge import agent, integrations


def _opp(opp_type: str = "fix_title_meta", target: str = "https://example.com/a", impact=8.0, effort=1) -> dict:
    return {
        "type": opp_type,
        "target": target,
        "impact": impact,
        "effort": effort,
        "score": impact / effort,
        "sources": ["gsc"],
        "evidence": {"query": "best crm for d2c", "page": target, "position": 7},
    }


def _fake_recompute(opps: list[dict]):
    def recompute(*args, **kwargs) -> dict:
        return {
            "count": len(opps),
            "top": opps,
            "quick_wins": [],
            "status": "done",
            "source_errors": {},
            "source_mix": {},
        }

    return recompute


VALID_FIX = json.dumps(
    {
        "description": "Rewrite title to lead with the query",
        "diff_before": {"title": "Home"},
        "diff_after": {"title": "Best CRM for D2C - claims need real sources"},
        "connector": "zip",
        "payload": {
            "type": "meta_patch",
            "url": "https://example.com/a",
            "title": "Best CRM for D2C",
            "meta_description": "Concrete promise with a call to action.",
        },
    }
)


def _queue_rows() -> list[dict]:
    from seoforge import db

    with db._conn() as conn:
        return [dict(r) for r in conn.execute("SELECT * FROM approval_queue").fetchall()]


def test_run_no_opportunities():
    # fresh isolated DB: the real recompute answers an empty queue with no work, no crash
    result = agent.run(trigger="manual")
    assert result["status"] == "no_work"
    runs = agent.run_history()
    assert runs and runs[0]["status"] == "no_work"
    assert agent.pending_fixes() == []


def test_generate_fix_insufficient_evidence(monkeypatch):
    monkeypatch.setattr(
        agent, "_call_llm", lambda prompt: '{"error": "insufficient_evidence", "reason": "no impressions"}'
    )
    fix = agent._generate_fix(_opp())
    assert fix is None  # the LLM refusing means skip, never a guessed fix


def test_generate_fix_unknown_type_is_refused(monkeypatch):
    def forbidden(prompt):
        raise AssertionError("the LLM must not be called for non-code opportunity types")

    monkeypatch.setattr(agent, "_call_llm", forbidden)
    assert agent._generate_fix({"type": "backlink_submission", "target": "Directory", "evidence": {}}) is None


def test_stage_fix_writes_to_db(monkeypatch):
    monkeypatch.setattr(integrations, "recompute", _fake_recompute([_opp()]))
    monkeypatch.setattr(agent, "_call_llm", lambda prompt: VALID_FIX)
    result = agent.run(trigger="manual", dry_run=False)
    assert result["status"] == "done" and result["fixes_staged"] == 1
    rows = _queue_rows()
    assert len(rows) == 1
    row = rows[0]
    assert row["status"] == "pending"
    assert row["opp_type"] == "fix_title_meta"
    assert row["target_url"] == "https://example.com/a"
    assert json.loads(row["fix_payload"])["type"] == "meta_patch"
    assert row["connector"] == "zip"
    assert agent.pending_fixes()[0]["id"] == row["id"]


def test_approve_fix_calls_connector(monkeypatch):
    monkeypatch.setattr(integrations, "recompute", _fake_recompute([_opp()]))
    monkeypatch.setattr(agent, "_call_llm", lambda prompt: VALID_FIX)
    agent.run(trigger="manual")
    fix_id = agent.pending_fixes()[0]["id"]

    calls: list[dict] = []

    class FakeConnector:
        name = "fake"

        def push(self, fix: dict) -> dict:
            calls.append(fix)
            return {"success": True, "url": "https://example.test/pr/1"}

    from seoforge import connectors

    monkeypatch.setattr(connectors, "get_connector", lambda name: FakeConnector())
    result = agent.approve_fix(fix_id, connector="zip")
    assert result.get("success") is True
    assert len(calls) == 1
    assert calls[0]["opp_type"] == "fix_title_meta"
    assert isinstance(calls[0]["fix_payload"], dict) and calls[0]["fix_payload"]["type"] == "meta_patch"

    with _queue_conn() as conn:
        row = conn.execute("SELECT status, ship_result FROM approval_queue WHERE id=?", (fix_id,)).fetchone()
    assert row["status"] == "shipped"
    assert json.loads(row["ship_result"])["success"] is True


def _queue_conn():
    from seoforge import db

    return db._conn()


def test_skip_fix(monkeypatch):
    monkeypatch.setattr(integrations, "recompute", _fake_recompute([_opp()]))
    monkeypatch.setattr(agent, "_call_llm", lambda prompt: VALID_FIX)
    agent.run(trigger="manual")
    fix_id = agent.pending_fixes()[0]["id"]
    result = agent.skip_fix(fix_id, reason="not this month")
    assert result == {"skipped": fix_id}
    with _queue_conn() as conn:
        row = conn.execute("SELECT status, ship_result FROM approval_queue WHERE id=?", (fix_id,)).fetchone()
    assert row["status"] == "skipped"
    assert json.loads(row["ship_result"])["reason"] == "not this month"


def test_run_records_trigger_and_detail(monkeypatch):
    monkeypatch.setattr(integrations, "recompute", _fake_recompute([]))
    agent.run(trigger="threshold", trigger_detail="click_delta_pct=-42 on /pricing")
    runs = agent.run_history()
    assert runs[0]["trigger"] == "threshold"
    assert runs[0]["trigger_detail"] == "click_delta_pct=-42 on /pricing"


def test_agent_does_not_deploy_without_approval(monkeypatch):
    monkeypatch.setattr(
        integrations,
        "recompute",
        _fake_recompute([_opp(), _opp(target="https://example.com/b", impact=5)]),
    )
    monkeypatch.setattr(agent, "_call_llm", lambda prompt: VALID_FIX)

    from seoforge import connectors

    def forbidden(name):
        raise AssertionError("connector must never ship without an explicit approve call")

    monkeypatch.setattr(connectors, "get_connector", forbidden)
    result = agent.run(trigger="manual", dry_run=False)
    assert result["status"] == "done"
    assert result["fixes_staged"] == 2  # two targets, deduplicated by URL
    assert {row["status"] for row in _queue_rows()} == {"pending"}
    assert len(agent.pending_fixes()) == 2


def test_dry_run_stages_nothing(monkeypatch):
    monkeypatch.setattr(integrations, "recompute", _fake_recompute([_opp()]))
    monkeypatch.setattr(agent, "_call_llm", lambda prompt: VALID_FIX)
    result = agent.run(trigger="manual", dry_run=True)
    assert result["status"] == "done"
    assert result["dry_run"] is True
    assert result["fixes_staged"] == 1  # counted, but ...
    assert _queue_rows() == []          # ... never written


def test_duplicate_targets_collapse(monkeypatch):
    monkeypatch.setattr(
        integrations,
        "recompute",
        _fake_recompute([_opp(), _opp(impact=9)]),  # same target twice
    )
    monkeypatch.setattr(agent, "_call_llm", lambda prompt: VALID_FIX)
    result = agent.run(trigger="manual")
    assert result["fixes_staged"] == 1
    assert len(_queue_rows()) == 1


def test_monitor_plan_cannot_ship_github(monkeypatch):
    monkeypatch.setattr(integrations, "recompute", _fake_recompute([_opp()]))
    monkeypatch.setattr(agent, "_call_llm", lambda prompt: VALID_FIX)
    agent.run(trigger="manual")

    # impersonate a monitor seat for the ship decision
    monkeypatch.setattr(
        agent.tenants,
        "ensure_owner",
        lambda: {"id": "t_monitor", "name": "M", "plan": "monitor", "status": "active", "created_at": "x", "notes": ""},
    )
    monkeypatch.setattr(agent.tenants, "gate", lambda tenant: {"gate": "open", "status": "active"})
    fix_id = agent.pending_fixes()[0]["id"]
    result = agent.approve_fix(fix_id, connector="github")
    assert "connector_not_allowed_on_plan" in result.get("error", "")
    assert result.get("plan_connector_fallback") == "zip"
    with _queue_conn() as conn:
        row = conn.execute("SELECT status FROM approval_queue WHERE id=?", (fix_id,)).fetchone()
    assert row["status"] == "pending"  # nothing shipped, nothing failed


def test_insufficient_evidence_never_stages(monkeypatch):
    monkeypatch.setattr(integrations, "recompute", _fake_recompute([_opp()]))
    monkeypatch.setattr(agent, "_call_llm", lambda prompt: '{"error": "insufficient_evidence"}')
    result = agent.run(trigger="manual")
    assert result["status"] == "done"
    assert result["fixes_staged"] == 0
    assert _queue_rows() == []


def test_unparseable_llm_output_never_stages(monkeypatch):
    monkeypatch.setattr(integrations, "recompute", _fake_recompute([_opp()]))
    for garbage in ("no json at all", "'{' + broken", '{"description": "missing payload"}'):
        monkeypatch.setattr(agent, "_call_llm", lambda p, g=garbage: g)
        result = agent.run(trigger="manual")
        assert result["fixes_staged"] == 0
    assert _queue_rows() == []
