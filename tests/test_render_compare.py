import json
import pytest
from seoforge import render_compare


def test_dom_comparison_tracks_metadata_links_schema_and_content(tmp_path):
    raw = tmp_path / "raw.html"
    rendered = tmp_path / "rendered.html"
    raw.write_text('<title>Loading</title><div id="root"></div>')
    rendered.write_text('<title>Product</title><h1>AI governance</h1><p>A verifiable record of model changes.</p><a href="/docs">Docs</a><script type="application/ld+json">{"@type":"SoftwareApplication"}</script>')
    result = render_compare.compare("https://example.com/", str(raw), str(rendered), browser="fixture",captured_at="2026-10-29T10:00:00Z")
    assert any(change["field"] == "title" for change in result["changes"])
    assert result["links"]["added"] == ["https://example.com/docs"]
    assert result["schema_types"]["added"] == ["SoftwareApplication"]
    assert result["content"]["difference"] > 0
    assert result["provenance"]["source"] == "supplied_html_snapshots"
    assert result["provenance"]["browser_and_capture_time_verified"] is False
    from pathlib import Path
    assert json.loads(Path(result["exports"]["json"]).read_text())["status"] == "compared"


def test_comparison_rejects_ambiguous_capture_time(tmp_path):
    with pytest.raises(ValueError, match="timezone"):
        render_compare.compare("https://example.com/", "not-read", "not-read", captured_at="2026-10-29T10:00:00")


def test_snapshot_limit_is_enforced(tmp_path, monkeypatch):
    monkeypatch.setattr(render_compare, "MAX_SNAPSHOT_BYTES", 5)
    path = tmp_path / "large.html"
    path.write_text("too much content")
    with pytest.raises(ValueError, match="limit"):
        render_compare.compare("https://example.com/", str(path), str(path))


def test_readiness_does_not_claim_an_unlaunched_browser():
    result = render_compare.readiness()
    assert result["browser_launch_verified"] is False
    assert result["automatic_rendering_enabled"] is False
    assert result["snapshot_comparison_available"] is True
