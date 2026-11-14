from seoforge import autopilot, aeo, integrations


def test_failed_checks_never_score_healthy(monkeypatch):
    def fail(*args, **kwargs):
        raise RuntimeError("provider unavailable")
    monkeypatch.setattr(autopilot.onpage, "audit", fail)
    monkeypatch.setattr(autopilot.technical, "report", fail)
    monkeypatch.setattr(autopilot.internal_links, "build_report", fail)
    monkeypatch.setattr(autopilot.aeo, "funnel_audit", fail)
    result = autopilot.diagnose()
    assert result["overall_score"] is None
    assert result["status"] == "incomplete"
    assert len(result["errors"]) == 4
    assert all(row["score"] is None for row in result["scores"].values())


def test_empty_checks_are_unknown(monkeypatch):
    monkeypatch.setattr(autopilot.onpage, "audit", lambda **kw: {"pages_audited": 0})
    monkeypatch.setattr(autopilot.technical, "report", lambda: {})
    monkeypatch.setattr(autopilot.internal_links, "build_report", lambda: {"pages": 0})
    monkeypatch.setattr(autopilot.aeo, "funnel_audit", lambda: {})
    assert autopilot.diagnose()["overall_score"] is None


def test_optional_configuration_exit_is_reported():
    def missing():
        raise SystemExit("configure provider")
    value, error = autopilot._safe(missing, label="provider")
    assert value is None and "configure provider" in error


def test_sources_only_name_observed_evidence():
    rows = [{"query": "tools", "page": "https://example.com", "position": 8,
             "impressions": 900, "ctr": .01}]
    assert integrations._gsc_striking(rows)[0]["sources"] == ["gsc"]
    assert integrations._gsc_lowctr(rows)[0]["sources"] == ["gsc"]


def test_aeo_scores_use_percentage_scale(monkeypatch):
    html = '<html><h2>What is this?</h2><h3>How does it work?</h3><p>A platform is a useful service. Price $99. Book a call.</p><a href="mailto:a@example.com">Contact</a><script>{"@type":"FAQPage"}</script><script>{"@type":"Product"}</script><script>{"@type":"Review"}</script></html>'
    monkeypatch.setattr(aeo, "_fetch", lambda url: html)
    cat = {"seed_questions": ["what platform service"]}
    for result in (aeo.stage_answered(cat, ["https://example.com"]),
                   aeo.stage_chosen(cat, ["https://example.com"])):
        assert 0 < result["score"] <= 100


def test_failed_citations_do_not_become_negative_measurements(monkeypatch):
    from seoforge import geo
    async def skipped(*args):
        return {"skipped": "missing key"}
    monkeypatch.setattr(geo, "_openai_citation", skipped)
    report = geo.ai_citation_check(["best tools"])
    assert report["measured"] == 0 and report["skipped"] == 1
    assert aeo.stage_cited()["cited_ratio_pct"] is None


def test_brand_mention_is_not_a_domain_citation(monkeypatch):
    from seoforge import geo
    async def mentioned(*args):
        return {"brand_cited": True, "domain_cited": False}
    monkeypatch.setattr(geo, "_openai_citation", mentioned)
    result = geo.ai_citation_check(["best tools"])
    assert result["measured"] == 1 and result["cited"] == 0


def test_indexnow_setup_and_rejection_never_count_submissions(monkeypatch):
    from seoforge import indexing
    assert indexing.indexnow_submit([])["submitted"] == 0
    assert indexing.indexnow_submit(["https://example.com"])["submitted"] == 0
    class Client:
        def __init__(self, **kwargs): pass
        def __enter__(self): return self
        def __exit__(self, *args): pass
        def post(self, *args, **kwargs):
            class Response:
                status_code = 403
            return Response()
    monkeypatch.setattr(indexing.httpx, "Client", Client)
    result = indexing.indexnow_submit(["https://example.com"], key="test")
    assert result["submitted"] == 0 and result["status"] == "failed"


def test_deprecated_ping_does_not_make_network_requests(monkeypatch):
    from seoforge import indexing
    def unexpected(*args, **kwargs):
        raise AssertionError("deprecated endpoint must not be called")
    monkeypatch.setattr(indexing.httpx, "get", unexpected)
    assert indexing.ping_sitemap()["google_ping"] == "deprecated"


def test_readiness_workflows_without_secret_values(monkeypatch):
    import json
    from seoforge import readiness
    monkeypatch.setattr(readiness.settings, "serp_tracker_api_key", "secret-must-not-leak")
    result = readiness.report()
    ids = [row["id"] for row in result["capabilities"]]
    assert ids[:9] == [
        "suite", "crawler", "ai_visibility", "paa", "schema",
        "ranks", "indexnow", "directories", "bot_logs",
    ]
    assert ids[9:] == ["agent", "connectors"]  # the rankra agent + connector rows
    assert result["live_verified"] == 0
    assert "secret-must-not-leak" not in json.dumps(result)


def test_other_site_never_uses_configured_sites_scores(monkeypatch):
    def unexpected(*args, **kwargs):
        raise AssertionError("wrong site evidence was read")
    monkeypatch.setattr(autopilot.onpage, "audit", unexpected)
    result = autopilot.diagnose("https://different-site.invalid")
    assert result["overall_score"] is None and result["status"] == "incomplete"


def test_crawl_failure_blocks_downstream_artifacts(monkeypatch):
    monkeypatch.setattr(autopilot, "discover", lambda target: {"error": "crawl failed"})
    def unexpected(*args, **kwargs):
        raise AssertionError("must not run downstream")
    monkeypatch.setattr(autopilot, "fix", unexpected)
    result = autopilot.run(phases=["discover", "fix"])
    assert result["status"] == "incomplete"
    assert result["phase_status"]["fix"] == "skipped"


def test_autopilot_refreshes_queue_without_extra_paid_volume(monkeypatch):
    monkeypatch.setattr(autopilot, "diagnose", lambda target: {"status": "measured"})
    calls = []
    def refresh(**kw):
        calls.append(kw)
        return {"count": 1}
    monkeypatch.setattr(autopilot.integrations, "recompute", refresh)
    result = autopilot.run(phases=["diagnose"])
    assert result["queue"]["count"] == 1
    assert calls == [{"include_volume": False}]


def test_empty_or_invalid_phases_cannot_claim_completion():
    import pytest
    assert autopilot.run(phases=[])["status"] == "incomplete"
    with pytest.raises(ValueError):
        autopilot.run(phases=["typo"])


def test_scheduler_does_not_label_returned_errors_done(monkeypatch):
    from seoforge import scheduler
    monkeypatch.setattr(scheduler, "nightly_delta", lambda: {"error": "provider failed"})
    result = scheduler.run_job({"name": "fake", "kind": "delta"})
    assert result["status"] == "failed"


def test_publisher_requires_explicit_destination(monkeypatch):
    from seoforge import publisher
    monkeypatch.delenv("LOCAL_REPO_PUBLIC_DIR", raising=False)
    assert publisher.deploy_local_repo()["status"] == "skipped"


def test_citation_host_matching_rejects_lookalikes(monkeypatch):
    from seoforge import geo
    monkeypatch.setattr(geo.settings, "site_url", "https://example.com")
    for text in ("example.com", "https://example.com.evil.org/page", "https://evil.org/example.com"):
        assert not geo.citation_evidence(text)["domain_cited"]
    assert geo.citation_evidence("Source: https://docs.example.com/page.")["domain_cited"]


def test_queue_collectors_fail_independently(monkeypatch):
    def fail():
        raise RuntimeError("audit unavailable")
    monkeypatch.setattr(integrations.onpage if hasattr(integrations, "onpage") else autopilot.onpage, "opportunities", fail)
    monkeypatch.setattr(integrations, "_volume_lookup", lambda *args, **kwargs: {})
    result = integrations.recompute(include_volume=False, persist=False)
    assert result["status"] == "incomplete"
    assert "onpage" in result["source_errors"]


def test_customer_categories_do_not_use_agency_templates(monkeypatch):
    monkeypatch.setattr(aeo.settings, "site_url", "https://northwindcipher.com")
    assert [c["id"] for c in aeo.site_categories()] == ["northwind-ai-governance"]
    corpus = aeo.llms_full_txt_from_crawl()
    assert "Verifiable AI audit trails" in corpus
    assert "Amazon marketing agency" not in corpus
    monkeypatch.setattr(aeo.settings, "site_url", "https://example.com")
    assert all(not c.get("domains") for c in aeo.site_categories())


def test_crawler_source_alias_is_consistent():
    items = [{"type": "fix_onpage", "target": "page", "impact": 2, "effort": 1,
              "sources": ["crawler"], "evidence": {}}]
    assert integrations._dedupe_score(items)[0]["sources"] == ["crawl"]
