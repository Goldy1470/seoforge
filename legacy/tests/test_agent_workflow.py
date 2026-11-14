import json
import zipfile

from seoforge import agent, gsc, integrations, scheduler
from test_agent import VALID_FIX, _fake_recompute, _opp


def test_agent_reviews_and_exports_the_same_change(monkeypatch):
    monkeypatch.setattr(integrations, "recompute", _fake_recompute([
        _opp("backlink_submission", "irrelevant", impact=10),
        _opp(),
    ]))
    monkeypatch.setattr(agent, "_call_llm", lambda prompt: VALID_FIX)

    assert agent.run(max_fixes=1)["fixes_staged"] == 1
    assert agent.run(max_fixes=1)["fixes_staged"] == 0
    draft = agent.pending_fixes()[0]
    assert draft["diff_after"]["title"] == draft["fix_payload"]["title"]
    assert "error" in agent.edit_fix(draft["id"], {"url": "https://other.example/"})
    assert agent.edit_fix(draft["id"], {"title": "Reviewed title"}) == {"edited": draft["id"]}
    assert agent.pending_fixes()[0]["diff_after"]["title"] == "Reviewed title"

    result = agent.approve_fix(draft["id"])
    with zipfile.ZipFile(result["zip_path"]) as bundle:
        manifest = json.loads(bundle.read("fix.json"))
    assert manifest["payload"]["title"] == manifest["diff_after"]["title"] == "Reviewed title"
    assert "error" in agent.approve_fix(draft["id"])


def test_search_console_property_and_constant_daily_clicks(monkeypatch):
    assert gsc._quote("sc-domain:example.com") == "sc-domain%3Aexample.com"
    windows = []

    def gsc_window(dims, start, end):
        from datetime import date
        days = (date.fromisoformat(end) - date.fromisoformat(start)).days + 1
        windows.append(days)
        return [{"keys": ["example", "https://example.com/"],
                 "clicks": 10 * days, "impressions": 100 * days, "position": 7}]

    monkeypatch.setattr(scheduler, "gsc_window", gsc_window)
    assert scheduler._gsc_delta() == []
    assert windows == [2, 7]


def test_fresh_agent_cycle_crawls_exports_and_rechecks(monkeypatch):
    import httpx

    from seoforge import crawler, db
    from seoforge.config import settings

    monkeypatch.setattr(settings, "site_url", "https://example.com")
    monkeypatch.setattr(settings, "gsc_property", "")
    original_crawl = crawler.crawl_site
    published_title = ""

    def serve(request):
        if request.url.path != "/":
            return httpx.Response(404)
        return httpx.Response(
            200, text=f"<html><head><title>{published_title}</title>"
            '<meta name="description" content="Example CRM for small shops.">'
            "</head><body><h1>Example CRM</h1></body></html>",
            headers={"content-type": "text/html"},
        )

    async def crawl(url):
        return await original_crawl(url, transport=httpx.MockTransport(serve),
                                    resolver=lambda host: "93.184.216.34")

    monkeypatch.setattr(crawler, "crawl_site", crawl)
    monkeypatch.setattr(agent, "_call_llm", lambda prompt: VALID_FIX)
    first = agent.run(refresh_crawl=True, max_fixes=1)
    assert first["fixes_staged"] == 1, first
    draft = agent.pending_fixes()[0]
    assert draft["target_url"] == "https://example.com/"
    assert set(draft["diff_after"]) == {"title"}
    result = agent.approve_fix(draft["id"])
    with zipfile.ZipFile(result["zip_path"]) as bundle:
        published_title = json.loads(bundle.read("fix.json"))["payload"]["title"]

    second = agent.run(refresh_crawl=True, max_fixes=1)
    assert second["crawl_id"] != first["crawl_id"]
    with db._conn() as conn:
        def report(run):
            return json.loads(conn.execute(
                "SELECT payload FROM reports WHERE id=?", (run["audit_report_id"],)
            ).fetchone()["payload"])
        finding = next(f for f in report(first)["findings"] if f["rule"] == "missing_title")
        assert finding["id"] in report(second)["delta"]["resolved"]

