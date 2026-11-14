import json
import pytest
from seoforge import international


@pytest.mark.parametrize("code", ["en", "en-US", "EN-us", "zh-Hans", "zh-Hant-TW", "x-default", "hi-IN"])
def test_valid_iso_combinations(code):
    assert international.validate_code(code)["valid"] is True


@pytest.mark.parametrize("code", ["", "en-UK", "en-EU", "xx-US", "en-123", "zh-Xxxx", "english", "en_US"])
def test_invalid_iso_combinations(code):
    assert international.validate_code(code)["valid"] is False


def page(url, alternates, **extra):
    return {"url":url,"status":200,"hreflang":json.dumps(alternates), **extra}


def test_valid_reciprocal_cluster_and_optional_x_default():
    links = [{"language":"en","url":"https://example.com/en"},{"language":"fr","url":"https://example.com/fr"}]
    result = international.audit([page("https://example.com/en",links),page("https://example.com/fr",links)])
    assert result["findings"] == [] and result["coverage"]["status"] == "checked"


def test_conflicts_self_reference_and_noindex_are_evidence_backed():
    pages = [page("https://example.com/en", [{"language":"fr","url":"https://example.com/fr"},{"language":"fr","url":"https://example.com/fr2"}]),
             page("https://example.com/fr", [], meta_robots="noindex", canonical="https://example.com/en")]
    result = international.audit(pages)
    rules = {finding["rule"] for finding in result["findings"]}
    assert {"hreflang_self_missing","hreflang_conflicting_targets","hreflang_return_missing","hreflang_target_noindex","hreflang_target_noncanonical"} <= rules
    assert result["coverage"]["unobserved_targets"] == ["https://example.com/fr2"]


def test_unobserved_targets_are_not_claimed_broken():
    result = international.audit([page("https://example.com/en",[{"language":"fr","url":"https://example.com/fr"}])])
    assert not any(f["rule"] in ("hreflang_target_error","hreflang_return_missing") for f in result["findings"])
    assert result["coverage"]["status"] == "partial"


def test_redirected_markup_does_not_prove_source_reciprocation():
    result = international.audit([page("https://example.com/en",[{"language":"fr","url":"https://example.com/old-fr"}]),
                                  page("https://example.com/old-fr",[], final_url="https://example.com/fr",initial_status=301)])
    assert any(f["rule"] == "hreflang_target_redirect" for f in result["findings"])
    assert not any(f["rule"] == "hreflang_return_missing" for f in result["findings"])


def test_registry_unavailable_is_unknown(monkeypatch):
    import sys
    monkeypatch.setitem(sys.modules, "pycountry", None)
    assert international.validate_code("en-US")["valid"] is None


def test_redirected_alias_does_not_create_source_cluster_defects():
    result = international.audit([page("https://example.com/old",[{"language":"en", "url":"https://example.com/new"}], final_url="https://example.com/new")])
    assert result["findings"] == []
