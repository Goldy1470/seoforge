from seoforge import db, gsc
from seoforge.config import settings


def test_property_switch_cannot_reuse_old_cache_when_refresh_fails(monkeypatch):
    monkeypatch.setattr(settings, "site_url", "https://example.com")
    monkeypatch.setattr(settings, "gsc_property", "sc-domain:example.com")
    monkeypatch.setattr(gsc, "query", lambda *a, **k: [
        {"keys": ["old query", "https://example.com/"], "clicks": 1,
         "impressions": 10, "ctr": .1, "position": 8}
    ])
    gsc.refresh_cache()
    assert gsc.cache_rows()[0][0]["query"] == "old query"
    monkeypatch.setattr(settings, "site_url", "https://other.example")
    monkeypatch.setattr(settings, "gsc_property", "sc-domain:other.example")

    def disconnected(*args, **kwargs):
        raise SystemExit("not connected")

    monkeypatch.setattr(gsc, "query", disconnected)
    assert gsc.cache_rows() == ([], False)
    with db._conn() as conn:
        assert conn.execute("SELECT COUNT(*) FROM gsc_cache").fetchone()[0] == 0


def test_empty_observation_is_cached_without_repeated_provider_calls(monkeypatch):
    monkeypatch.setattr(settings, "site_url", "https://example.com")
    monkeypatch.setattr(settings, "gsc_property", "sc-domain:example.com")
    calls = []
    monkeypatch.setattr(gsc, "query", lambda *a, **k: calls.append(k) or [])
    assert gsc.cache_rows() == ([], False)
    assert gsc.cache_rows() == ([], False)
    assert len(calls) == 1
