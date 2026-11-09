import asyncio
import json
import httpx
from seoforge import crawler, db, safe_fetch, site_audit


def test_redirect_trace_keeps_original_status_and_terminal_headers():
    def handler(request):
        if request.url.path == "/start": return httpx.Response(301, headers={"location": "/middle"})
        if request.url.path == "/middle": return httpx.Response(302, headers={"location": "/final"})
        return httpx.Response(200, text="<h1>Final</h1>", headers={"content-type": "text/html", "x-robots-tag": "noindex"})
    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await safe_fetch.fetch("https://example.com/start", client=client, resolver=lambda host: "93.184.216.34")
    response = asyncio.run(run())
    assert [hop["status"] for hop in response.redirect_chain] == [301,302]
    assert response.url == "https://example.com/final" and response.status == 200
    assert response.response_headers["x-robots-tag"] == "noindex"


def test_redirect_to_http_error_retains_trace():
    def handler(request):
        return httpx.Response(301, headers={"location": "/missing"}) if request.url.path == "/start" else httpx.Response(404)
    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await crawler._fetch(client, "https://example.com/start", None, resolver=lambda host: "93.184.216.34")
    response, _ = asyncio.run(run())
    assert response.initial_status == 301 and response.status == 404
    assert response.url == "https://example.com/missing" and response.error_code == "http_error"


def test_network_error_is_not_a_robots_block():
    def handler(request): raise httpx.ConnectError("offline")
    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await crawler._fetch(client, "https://example.com/", None, resolver=lambda host: "93.184.216.34")
    response, _ = asyncio.run(run())
    assert response.status == 0 and response.error_code == "unreachable"


def test_heading_language_and_pagination_fields_respect_base():
    html = '<base href="/docs/"><h1>First</h1><h1>Second</h1><h2>A</h2><h2>B</h2><link rel="alternate" hreflang="fr" href="fr"><link rel="next" href="?page=2">'
    page = crawler._parse_page("https://example.com/", html, "https://example.com/")
    assert (page["h1_first"], page["h1_second"], page["h2_first"], page["h2_second"]) == ("First","Second","A","B")
    assert page["hreflang"] == [{"language": "fr", "url": "https://example.com/docs/fr"}]
    assert page["pagination"]["next"] == ["https://example.com/docs/?page=2"]


def test_new_evidence_survives_database_and_export():
    from tests.test_site_audit import seed
    seed("evidence", [("https://example.com/start",200,"Title")])
    with db._conn() as conn:
        conn.execute("UPDATE pages SET initial_status=301, final_url='https://example.com/final', redirect_chain=?, h1_first='First', h1_second='Second', response_headers=?",
                     (json.dumps([{ "url": "https://example.com/start", "status":301, "location":"https://example.com/final"}]), json.dumps({"x-robots-tag":"noindex"})))
    result = site_audit.build()
    assert any(f["rule"] == "header_noindex" for f in result["findings"])
    import csv
    with open(site_audit.export_crawl_inventory()["path"], encoding="utf-8-sig") as handle:
        row = next(csv.DictReader(handle))
    assert row["Status Code"] == "301" and row["Final Status Code"] == "200"
    assert row["H1-1"] == "First" and row["H1-2"] == "Second"


def test_trend_uses_calendar_order_and_requires_complete_values():
    from seoforge import keywords
    months = [{"year":2026, "month":month, "search_volume":100 if month <= 3 else 200} for month in range(1,7)]
    assert keywords._trend(list(reversed(months))) == "up"
    assert keywords._trend(months) == "up"
    months[-1]["search_volume"] = None
    assert keywords._trend(months) is None
    months[-1] = {"year":2026, "month":8, "search_volume":200}
    assert keywords._trend(months) is None


def test_keyword_report_sends_market_and_exports_provenance(monkeypatch):
    from seoforge import keywords, research_reports
    def handler(request):
        payload = json.loads(request.content)[0]
        assert payload["location_code"] == 2356 and payload["language_code"] == "hi"
        return httpx.Response(200, json={"status_code":20000,"tasks":[{"status_code":20000,"result":[{"items":[
            {"keyword":"best AI audit trail", "keyword_info":{"search_volume":0,"competition":0},"keyword_properties":{"keyword_difficulty":0}}]}]}]})
    monkeypatch.setattr(keywords, "_dfs_client", lambda: httpx.AsyncClient(base_url="https://provider.test",transport=httpx.MockTransport(handler)))
    result = asyncio.run(research_reports.keyword_report("AI audit",2356,"hi"))
    assert result["request"]["language_code"] == "hi"
    assert result["rows"][0]["volume"] == 0 and result["rows"][0]["difficulty"] == 0
    assert result["rows"][0]["intent_candidate"]["method"] == "keyword_token_heuristic"
    from pathlib import Path
    assert Path(result["exports"]["csv"]).is_file()
    assert json.loads(Path(result["exports"]["json"]).read_text())["source"] == "dataforseo"


def test_domain_gap_uses_competitor_first_and_organic_dataset(monkeypatch):
    from seoforge import keywords, research_reports
    seen = []
    def handler(request):
        payload = json.loads(request.content)[0]
        seen.append(payload)
        return httpx.Response(200,json={"status_code":20000,"cost":0.01,"tasks":[{"id":"task-fixture", "status_code":20000,"result":[{"total_count":5,"items":[
            {"keyword_data":{"keyword":"AI audit trails","keyword_info":{"search_volume":100},"keyword_properties":{"keyword_difficulty":12}},
             "first_domain_serp_element":{"rank_group":3,"url":"https://rival.com/audit"}}]}]}]})
    monkeypatch.setattr(keywords, "_dfs_client", lambda: httpx.AsyncClient(base_url="https://provider.test",transport=httpx.MockTransport(handler)))
    result = asyncio.run(research_reports.domain_gap("ours.com","rival.com",limit=10))
    assert len(seen) == 1
    assert seen[0]["target1"] == "rival.com" and seen[0]["target2"] == "ours.com"
    assert seen[0]["intersections"] is False and seen[0]["item_types"] == ["organic"]
    assert result["rows"][0]["competitor_position"] == 3 and result["rows"][0]["own_position"] is None
    assert result["coverage"]["truncated"] is True


def test_unmarked_intent_remains_unknown():
    from seoforge import research_reports
    assert research_reports.intent_candidate("CooL")["value"] is None


def test_redirect_headers_are_distinct_from_terminal_headers():
    def handler(request):
        if request.url.path == "/start":
            return httpx.Response(301, headers={"location":"/final", "x-robots-tag":"noindex"})
        return httpx.Response(200,text="<h1>Final</h1>",headers={"content-type":"text/html", "x-robots-tag":"index"})
    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await safe_fetch.fetch("https://example.com/start", client=client, resolver=lambda host:"93.184.216.34")
    result = asyncio.run(run())
    assert result.redirect_chain[0]["response_headers"]["x-robots-tag"] == "noindex"
    assert result.response_headers["x-robots-tag"] == "index"
