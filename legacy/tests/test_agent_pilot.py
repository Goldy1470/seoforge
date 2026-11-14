import json

from seoforge import agent, db, integrations, onpage, scheduler, technical


def test_pilot_schedule_excludes_legacy_jobs_and_keeps_cadence(monkeypatch):
    scheduler.ensure_defaults()
    calls = []

    def fake_run(**kwargs):
        calls.append(kwargs)
        return {"status": "done"}

    monkeypatch.setattr(agent, "run", fake_run)
    monkeypatch.setattr(scheduler.settings, "gsc_property", "sc-domain:example.com")
    mover = {"page": "https://example.com/", "click_delta_pct": -50}
    monkeypatch.setattr(scheduler, "_gsc_delta", lambda: [mover])

    results = scheduler.tick(pilot=True)
    assert {job["name"] for job in results} == {"pilot_weekly_crawl", "pilot_search_monitor"}
    assert calls == [{"trigger": "schedule", "max_fixes": 1, "refresh_crawl": True}]
    assert scheduler.tick(pilot=True)[0]["status"] == "idle"
    with db._conn() as conn:
        report = conn.execute("SELECT payload FROM reports WHERE kind='pilot_search_monitor'").fetchone()
    assert json.loads(report["payload"])["movers"] == [mover]


def test_agent_queue_uses_crawl_when_search_console_fails(monkeypatch):
    def unavailable():
        raise RuntimeError("provider unavailable")

    def unexpected(*args, **kwargs):
        raise AssertionError("optional collector was called")

    monkeypatch.setattr(integrations, "db_cached_gsc", unavailable)
    monkeypatch.setattr(integrations, "_volume_lookup", unexpected)
    monkeypatch.setattr(integrations, "_backlink_directories", unexpected)
    monkeypatch.setattr(integrations, "_ai_visibility_gap", unexpected)
    monkeypatch.setattr(technical, "opportunities", lambda: [])
    monkeypatch.setattr(onpage, "opportunities", lambda: [
        {"type": "fix_onpage", "target": "title|https://example.com/", "impact": 3,
         "effort": 1, "sources": ["crawl"], "evidence": {}}
    ])

    result = integrations.recompute(core_only=True, persist=False)
    assert result["source_errors"] == {"gsc": "RuntimeError"}
    assert result["source_mix"]["crawl"]
    assert [item["type"] for item in result["top"]] == ["fix_onpage"]


def test_pilot_rejects_unrelated_search_console_property(monkeypatch):
    from seoforge import gsc

    monkeypatch.setattr(scheduler.settings, "site_url", "https://www.example.com/")
    monkeypatch.setattr(scheduler.settings, "gsc_property", "sc-domain:other.example")

    def unexpected(*args):
        raise AssertionError("Unrelated property must not be queried")

    monkeypatch.setattr(scheduler, "_gsc_delta", unexpected)
    monkeypatch.setattr(integrations, "db_cached_gsc", unexpected)
    assert scheduler.monitor_search()["status"] == "failed"
    assert integrations.recompute(core_only=True, persist=False)["source_errors"]["gsc"] == "property_does_not_cover_site"
    assert gsc.property_covers_site("sc-domain:example.com", "https://www.example.com/")
    assert gsc.property_covers_site("https://www.example.com/blog/", "https://www.example.com/blog/post")
    assert not gsc.property_covers_site("https://www.example.com/blog/", "https://www.example.com/blogger")
    assert not gsc.property_covers_site("sc-domain:example.com", "https://notexample.com/")
