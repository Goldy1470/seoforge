"""Connectors: ship results are dicts, config errors are honest, routing is exact.

No test connects anywhere: the no-credential paths exercise the offline
guard rails; the ZIP connector writes into the test's isolated exports dir.
"""
from __future__ import annotations

import json
import zipfile
from pathlib import Path

from seoforge import connectors
from seoforge.connectors.github import GitHubConnector
from seoforge.connectors.shopify import ShopifyConnector
from seoforge.connectors.webflow import WebflowConnector
from seoforge.connectors.wordpress import WordPressConnector
from seoforge.connectors.zip_bundle import ZipBundleConnector


FIX = {
    "opp_type": "fix_title_meta",
    "target_url": "https://test.example/",
    "fix_payload": {
        "type": "meta_patch",
        "title": "New Title",
        "meta_description": "New meta",
    },
    "diff_before": {"title": "Old Title"},
    "diff_after": {"title": "New Title"},
    "fix_description": "Test fix",
    "evidence": {"query": "test"},
    "impact": 7,
    "effort": 1,
}


def test_zip_bundle_always_works():
    result = ZipBundleConnector().push(dict(FIX))
    assert result.get("success") is True
    zip_path = Path(result["zip_path"])
    assert zip_path.is_file()
    assert zip_path.name.startswith("fix_fix_title_meta_")

    with zipfile.ZipFile(zip_path) as zf:
        names = zf.namelist()
        assert "CHANGES.md" in names and "fix.json" in names
        payload = json.loads(zf.read("fix.json"))
        assert payload["target_url"] == FIX["target_url"]
        assert payload["payload"]["title"] == "New Title"
        changes = zf.read("CHANGES.md").decode()
        assert "New Title" in changes


def test_github_no_token(monkeypatch):
    monkeypatch.setenv("GITHUB_TOKEN", "")
    monkeypatch.setenv("GITHUB_REPO", "")
    result = GitHubConnector().push(dict(FIX))
    assert result.get("error") == "not_configured"
    assert set(result["missing"]) == {"GITHUB_TOKEN", "GITHUB_REPO"}


def test_wordpress_no_creds(monkeypatch):
    monkeypatch.setenv("WP_API_URL", "")
    monkeypatch.setenv("WP_USERNAME", "")
    monkeypatch.setenv("WP_APP_PASSWORD", "")
    result = WordPressConnector().push(dict(FIX))
    assert result.get("error") == "not_configured"


def test_wordpress_url_set_but_password_missing(monkeypatch):
    monkeypatch.setenv("WP_API_URL", "https://site.example")
    monkeypatch.delenv("WP_USERNAME", raising=False)
    monkeypatch.delenv("WP_APP_PASSWORD", raising=False)
    result = WordPressConnector().push(dict(FIX))
    assert result.get("error") == "not_configured"
    assert "WP_USERNAME" in result.get("missing", [])


def test_shopify_and_webflow_stubs():
    shopify = ShopifyConnector().push(dict(FIX))
    webflow = WebflowConnector().push(dict(FIX))
    assert shopify["error"] == "shopify_connector_coming_soon"
    assert "SHOPIFY_STORE_DOMAIN" in shopify["required_env"]
    assert webflow["error"] == "webflow_connector_coming_soon"
    assert "WEBFLOW_API_TOKEN" in webflow["required_env"]


def test_get_connector_routing():
    assert isinstance(connectors.get_connector("github"), GitHubConnector)
    assert isinstance(connectors.get_connector("WordPress"), WordPressConnector)
    assert isinstance(connectors.get_connector("shopify"), ShopifyConnector)
    assert isinstance(connectors.get_connector("webflow"), WebflowConnector)
    unknown = connectors.get_connector("carrier-pigeon")
    assert isinstance(unknown, ZipBundleConnector)  # everything unrecognized ships as ZIP


def test_zip_carries_unsupported_payload_types_for_human_review():
    fix = dict(FIX, fix_payload={"type": "dns_rebind"})
    result = ZipBundleConnector().push(fix)
    assert result.get("success") is True


def test_github_patch_helpers():
    content, applied = GitHubConnector._replace_first(
        "<html><head><title>Old</title></head></html>",
        r"<title\b[^>]*>(.*?)</title\s*>",
        lambda _m: "<title>New</title>",
    )
    assert applied == 1 and "<title>New</title>" in content

    content, applied = GitHubConnector._inject_html_head(
        "<html><head><title>x</title></head></html>",
        '<script type="application/ld+json">{}</script>',
    )
    assert applied == 1 and "application/ld+json" in content

    content, applied = GitHubConnector._inject_html_head(
        "<html><body>hi</body></html>", '<link rel="canonical" href="/">'
    )
    assert applied == 0  # no <head> to inject into: refuse, never guess
