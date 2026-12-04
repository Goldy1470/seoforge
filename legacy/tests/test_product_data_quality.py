import asyncio
import httpx
import pytest
from seoforge import crawler, keywords


def envelope(items):
    return {"status_code": 20000, "tasks": [{"status_code": 20000, "result": [{"items": items}]}]}


def client_for(monkeypatch, payload):
    def handler(request):
        return httpx.Response(200, json=payload)
    monkeypatch.setattr(keywords, "_dfs_client", lambda: httpx.AsyncClient(base_url="https://provider.test", transport=httpx.MockTransport(handler)))


def test_keyword_difficulty_is_not_traffic_value_or_advertising_competition(monkeypatch):
    item = {"keyword": "ai governance", "keyword_info": {"search_volume": 0, "competition": .8, "cpc": 0},
            "keyword_properties": {"keyword_difficulty": 0}, "serp_info": {"ranked_organic_metrics": {"etv": 99123}}}
    client_for(monkeypatch, envelope([item]))
    result = asyncio.run(keywords.keyword_suggestions("ai governance"))[0]
    assert result["difficulty"] == 0 and result["volume"] == 0 and result["cpc"] == 0
    assert result["competition_metric"] == "paid_search_competition"
    item.pop("keyword_properties")
    client_for(monkeypatch, envelope([item]))
    assert asyncio.run(keywords.keyword_suggestions("ai governance"))[0]["difficulty"] is None


@pytest.mark.parametrize("payload", [{}, {"status_code": 40200}, {"status_code": 20000, "tasks": []},
    {"status_code": 20000, "tasks": [{"status_code": 40501, "result": None}]},
    {"status_code": 20000, "tasks": [{"status_code": 20000, "result": None}]}])
def test_provider_errors_never_become_empty_success(monkeypatch, payload):
    client_for(monkeypatch, payload)
    with pytest.raises(keywords.ProviderResponseError):
        asyncio.run(keywords.keyword_suggestions("test"))


def test_paa_uses_question_title_not_expanded_answer_shape(monkeypatch):
    client_for(monkeypatch, envelope([{"type": "people_also_ask", "items": [
        {"title": "What is AI governance?", "expanded_element": [{"description": "An answer"}]},
        {"title": "What is AI governance?", "expanded_element": None}, {"title": None}]}]))
    result = asyncio.run(keywords.serp("AI governance"))
    assert result["people_also_ask"] == ["What is AI governance?"]


def test_jsonld_is_read_before_scripts_are_removed():
    html = '<html><script type="application/ld+json">{"@graph":[{"@type":["Organization","Corporation"]},{"@type":"FAQPage"}]}</script><h1>Visible</h1></html>'
    page = crawler._parse_page("https://example.com/", html, "https://example.com/")
    assert page["jsonld"] == ["Organization", "Corporation", "FAQPage"]
    assert "Corporation" not in page["first_text"]


def test_invalid_schema_and_decorative_alt_are_distinct():
    html = '<script type="application/ld+json">broken</script><img alt=""><img><img alt="Product">'
    page = crawler._parse_page("https://example.com/", html, "https://example.com/")
    assert page["jsonld"] == ["INVALID"]
    assert page["images_missing_alt"] == 1


def test_rank_report_never_calls_unmeasured_keywords_lost():
    from seoforge import rank_report, serp_tracking as ranks
    ranks.add_domain("example.com")
    ranks.add_keyword("new keyword", "example.com")
    result = rank_report.build("example.com")
    assert result["status"] == "not_measured"
    assert result["states"] == {"not_measured": 1}


def test_rank_report_keeps_failed_observations_unknown():
    from seoforge import rank_report, serp_tracking as ranks
    ranks.add_domain("example.com")
    keyword = ranks.add_keyword("ranked keyword", "example.com")
    ranks.record_scrape_result(keyword["id"], position=3)
    ranks.record_scrape_result(keyword["id"], position=0, error="unavailable")
    result = rank_report.build("example.com")
    assert result["observations"][0]["state"] == "collection_failed"
    assert result["observations"][0]["position"] is None


def test_competitor_citations_reject_lookalikes():
    from seoforge import prompts
    result = prompts.parse_response("A useful answer", [{"url": "https://rival.com.evil.org"}, {"url": "https://rival.com/page"}],
                                    {"name": "Our brand", "domains": ["ours.com"]}, competitors=[{"id": "r", "name": "Rival", "domain": "rival.com"}])
    assert result["competitor_mentions"][0]["citation_count"] == 1


def test_schema_does_not_invent_offer_expiry_or_adjust_ratings():
    from seoforge import struct
    args = ("id", "Product", "Description", "https://example.com/p", "https://example.com/p.png", "0")
    assert "priceValidUntil" not in struct.product(*args)["offers"]
    with pytest.raises(ValueError, match="rating"):
        struct.product(*args, reviews=[{"author": "A", "rating": 8}])
    with pytest.raises(ValueError, match="author"):
        struct.product(*args, reviews=[{"rating": 4}])
    assert struct.faq([("Question", "Answer")])["@id"] == struct.faq([("Question", "Answer")])["@id"]
