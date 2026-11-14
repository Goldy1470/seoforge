"""Composio managed-auth integrations, offline end to end.

httpx is faked at the module boundary (same discipline as the billing
tests): the Composio REST v3.1 client never opens a socket, and the
connector transport gets scripted provider responses, so full ships run
through proxy execute without a single provider token in this process.

The rules these tests pin down:
 - the browser only ever carries OUR ref; account ids and statuses are
   read from our server-side row plus Composio's API, never the request
 - proxy endpoints are relative to the connected provider, query strings
   ride the documented parameters array
 - no Authorization header (or token) ever rides our outgoing payload
 - without a verified ACTIVE connected account, direct env connectors
   remain the fallback
"""
from __future__ import annotations

import base64
import json

import httpx
import pytest
from fastapi.testclient import TestClient

from seoforge.composio import BASE
from seoforge.connectors.github import GitHubConnector
from seoforge.connectors.managed_auth import ComposioGitHubConnector, ComposioWordPressConnector
from seoforge.connectors.wordpress import WordPressConnector


@pytest.fixture()
def client():
    from seoforge.dashboard import app

    return TestClient(app, follow_redirects=False)


def _enabled(monkeypatch):
    from seoforge.config import settings

    monkeypatch.setattr(settings, "composio_api_key", "sk_composio_test", raising=False)
    return settings


def _seed_row(**overrides) -> dict:
    """Insert one connection row directly - what start_connection would
    store after the server-side link response."""
    from seoforge import db

    row = {
        "tenant_id": "owner",
        "toolkit": "github",
        "composio_user_id": "rankra:owner",
        "session_id": "ses_x",
        "connected_account_id": "ca_x",
        "link_ref": "ref_x",
        "status": "pending",
    }
    row.update(overrides)
    with db._conn() as conn:
        conn.execute(
            "INSERT INTO composio_accounts(tenant_id, toolkit, composio_user_id, session_id,"
            " connected_account_id, link_ref, status, created_at) VALUES (?,?,?,?,?,?,?,?)",
            (
                row["tenant_id"],
                row["toolkit"],
                row["composio_user_id"],
                row["session_id"],
                row["connected_account_id"],
                row["link_ref"],
                row["status"],
                db.now(),
            ),
        )
    return row


def _row_status(ref: str) -> str:
    from seoforge import db

    with db._conn() as conn:
        return conn.execute(
            "SELECT status FROM composio_accounts WHERE link_ref = ?", (ref,)
        ).fetchone()[0]


# ------------------------------------------------------------------ handshake


def test_connect_starts_handshake_and_redirects(client, monkeypatch):
    _enabled(monkeypatch)
    posts: list[dict] = []

    def fake_post(url, headers=None, json=None, timeout=None):
        posts.append({"url": url, "headers": headers, "body": json})
        if "/tool_router/session" in url and "/link" not in url:
            return httpx.Response(200, json={"session_id": "ses_1"})
        return httpx.Response(
            200,
            json={"redirect_url": "https://composio.test/connect/start", "connected_account_id": "ca_1"},
        )

    monkeypatch.setattr(httpx, "post", fake_post)
    response = client.post("/console/connections/github/connect")
    assert response.status_code == 303
    assert response.headers["location"] == "https://composio.test/connect/start"

    session_body, link_body = posts[0]["body"], posts[1]["body"]
    assert posts[0]["url"] == f"{BASE}/tool_router/session"
    assert session_body["user_id"] == "rankra:owner"  # stable directory id, not a browser claim
    assert session_body["toolkits"] == {"enable": ["github"]}
    assert link_body["toolkit"] == "github"
    assert "/console/connections/github/callback?ref=" in link_body["callback_url"]

    from seoforge import composio

    ref = link_body["callback_url"].split("ref=")[-1]
    row = composio.pending_row(ref)
    assert row["session_id"] == "ses_1" and row["connected_account_id"] == "ca_1"
    assert row["status"] == "pending"


def test_connect_refuses_without_key(client, monkeypatch):
    from seoforge.config import settings

    monkeypatch.setattr(settings, "composio_api_key", "", raising=False)
    response = client.post("/console/connections/github/connect")
    assert response.status_code == 503
    assert "COMPOSIO_API_KEY" in response.text


def test_callback_ignores_browser_ids_and_confirms_active(client, monkeypatch):
    _enabled(monkeypatch)
    _seed_row()
    seen: list[str] = []

    def fake_get(url, headers=None, timeout=None):
        seen.append(url)
        return httpx.Response(200, json={"status": "ACTIVE"})

    monkeypatch.setattr(httpx, "get", fake_get)
    # a browser may append all kinds of ids: none of them are read
    page = client.get("/console/connections/github/callback?ref=ref_x&connected_account_id=ca_evil")
    assert "Connected" in page.text
    assert any("/connected_accounts/ca_x" in u for u in seen)  # only OUR stored id was polled
    assert not any("ca_evil" in u for u in seen)

    from seoforge import composio

    assert composio.active_account("github")["connected_account_id"] == "ca_x"

    # forged ref: unknown page, no API call, no row invented
    seen.clear()
    forged = client.get("/console/connections/github/callback?ref=forged&connected_account_id=ca_evil")
    assert "Unknown connection" in forged.text
    assert seen == []
    assert len(composio.list_accounts()) == 1

    # a ref belonging to another toolkit never verifies under this route
    _seed_row(toolkit="wordpress", connected_account_id="ca_wp", link_ref="ref_wp")
    mismatch = client.get("/console/connections/github/callback?ref=ref_wp")
    assert "Unknown connection" in mismatch.text


def test_recheck_records_transitions_and_terminal(client, monkeypatch):
    _enabled(monkeypatch)
    _seed_row()

    monkeypatch.setattr(httpx, "get", lambda *a, **k: httpx.Response(200, json={"status": "INACTIVE"}))
    page = client.post("/console/connections/github/check", data={"ref": "ref_x"})
    assert "Almost there" in page.text
    assert _row_status("ref_x") == "INACTIVE"

    monkeypatch.setattr(httpx, "get", lambda *a, **k: httpx.Response(200, json={"status": "ACTIVE"}))
    page = client.post("/console/connections/github/check", data={"ref": "ref_x"})
    assert "Connected" in page.text
    assert _row_status("ref_x") == "ACTIVE"

    # expired after the fact: terminal rows stop routing through the proxy
    monkeypatch.setattr(httpx, "get", lambda *a, **k: httpx.Response(200, json={"status": "REVOKED"}))
    page = client.post("/console/connections/github/check", data={"ref": "ref_x"})
    assert "ended" in page.text
    assert _row_status("ref_x") == "REVOKED"

    from seoforge import composio

    assert composio.active_account("github") is None


# ------------------------------------------------------------------ proxy seam


def test_proxy_request_shape(monkeypatch):
    from seoforge import composio

    _enabled(monkeypatch)
    account = {
        "toolkit": "github",
        "composio_user_id": "u1",
        "connected_account_id": "ca_1",
        "status": "ACTIVE",
    }
    seen: list[dict] = []

    def fake_post(url, headers=None, json=None, timeout=None):
        seen.append({"url": url, "headers": headers, "body": json})
        return httpx.Response(200, json={"status": 200, "data": {"ok": 1}, "headers": {}})

    monkeypatch.setattr(httpx, "post", fake_post)
    result = composio.proxy_request(
        "github", account, "/repos/o/r/contents/index.html?ref=main", method="GET"
    )
    assert result == {"status_code": 200, "json": {"ok": 1}, "text": '{"ok": 1}'}
    payload = seen[0]["body"]
    assert seen[0]["url"] == f"{BASE}/tools/execute/proxy"
    assert "Authorization" not in json.dumps(payload)  # credentials injected by Composio
    assert payload["connected_account_id"] == "ca_1"
    assert payload["user_id"] == "u1"
    assert payload["endpoint"] == "/repos/o/r/contents/index.html"  # query moved out
    assert payload["parameters"] == [{"name": "ref", "value": "main", "type": "query"}]

    # toolkit mismatch refuses before any call: a row never signs another provider
    wrong = composio.proxy_request("wordpress", account, "/x")
    assert wrong.get("error") == "composio_toolkit_mismatch"


def test_proxy_request_error_mapping(monkeypatch):
    from seoforge import composio

    _enabled(monkeypatch)
    account = {"toolkit": "github", "composio_user_id": "u1", "connected_account_id": "ca_1"}

    def fake_post(url, headers=None, json=None, timeout=None):
        return httpx.Response(
            403, json={"error": {"message": "forbidden resource", "code": 7, "slug": "s", "status": 403}}
        )

    monkeypatch.setattr(httpx, "post", fake_post)
    result = composio.proxy_request("github", account, "/repos/o/r")
    assert result.get("error", "").startswith("composio_proxy: composio_403: forbidden resource")


# ------------------------------------------------------------------ ships


def test_github_ship_runs_entirely_on_managed_connection(monkeypatch):
    _enabled(monkeypatch)
    monkeypatch.setenv("GITHUB_REPO", "owner/repo")
    monkeypatch.setenv("GITHUB_BASE_BRANCH", "main")
    monkeypatch.setenv("GITHUB_TOKEN", "")  # no PAT in this process
    _seed_row(link_ref="ref_ship", connected_account_id="ca_ship", status="ACTIVE")

    proxy_calls: list[dict] = []

    def fake_post(url, headers=None, json=None, timeout=None):
        payload = json
        proxy_calls.append(payload)
        endpoint, method = payload["endpoint"], payload["method"]
        if method == "GET" and endpoint.endswith("/contents/index.html"):
            content = base64.b64encode("<html><head><title>Old</title></head></html>".encode()).decode()
            return httpx.Response(200, json={"status": 200, "data": {"sha": "s1", "content": content}})
        if method == "GET" and endpoint.endswith("/git/ref/heads/main"):
            return httpx.Response(200, json={"status": 200, "data": {"object": {"sha": "basesha"}}})
        if method == "POST" and endpoint.endswith("/git/refs"):
            return httpx.Response(200, json={"status": 201, "data": {"ref": payload["body"]["ref"]}})
        if method == "PUT":
            return httpx.Response(200, json={"status": 201, "data": {"commit": {"sha": "c2"}}})
        if method == "POST" and endpoint.endswith("/pulls"):
            return httpx.Response(
                200, json={"status": 201, "data": {"number": 9, "html_url": "https://github.test/owner/repo/pull/9"}}
            )
        if method == "POST" and "/issues/9/labels" in endpoint:
            return httpx.Response(200, json={"status": 200, "data": {}})
        raise AssertionError(f"unexpected proxy call {method} {endpoint}")

    monkeypatch.setattr(httpx, "post", fake_post)

    from seoforge import connectors

    connector = connectors.get_connector("github")
    assert type(connector) is ComposioGitHubConnector
    fix = {
        "opp_type": "fix_title_meta",
        "target_url": "https://test.example/",
        "fix_payload": {
            "type": "meta_patch",
            "title": "New Title",
            "meta_description": "New meta",
            "file_path": "index.html",
        },
        "diff_before": {"title": "Old Title"},
        "diff_after": {"title": "New Title"},
        "fix_description": "Composio ship",
        "evidence": {"q": "x"},
        "impact": 7,
        "effort": 1,
    }
    result = connector.push(fix)

    assert result.get("success") is True
    assert result["pr_url"] == "https://github.test/owner/repo/pull/9"
    assert result["connector"] == "github"
    assert result["changes_applied"] == ["title"]
    assert result["branch"].startswith("rankra/fix-")
    assert len(proxy_calls) == 6  # GET file, GET base ref, create branch, commit, PR, labels

    blob = json.dumps(proxy_calls)
    assert "Authorization" not in blob and "GITHUB_TOKEN" not in blob
    assert all(pc["connected_account_id"] == "ca_ship" for pc in proxy_calls)
    assert all(pc["user_id"] == "rankra:owner" for pc in proxy_calls)
    assert all(not pc["endpoint"].startswith("http") for pc in proxy_calls)  # provider-relative only


def test_wordpress_ship_runs_on_managed_connection(monkeypatch):
    _enabled(monkeypatch)
    monkeypatch.setenv("WP_API_URL", "")  # no env creds: the connection is the config
    _seed_row(
        toolkit="wordpress",
        connected_account_id="ca_wp",
        link_ref="ref_wp_active",
        status="ACTIVE",
    )

    calls: list[dict] = []

    def fake_post(url, headers=None, json=None, timeout=None):
        payload = json
        calls.append(payload)
        if payload["endpoint"].endswith("/wp-json/wp/v2/posts"):
            return httpx.Response(
                200, json={"status": 200, "data": [{"id": 5, "link": "https://site.example/post"}]}
            )
        if payload["endpoint"].endswith("/wp-json/wp/v2/pages"):
            return httpx.Response(200, json={"status": 200, "data": []})  # not a page
        if payload["method"] == "POST" and payload["endpoint"].endswith("/wp-json/wp/v2/posts/5"):
            return httpx.Response(200, json={"status": 200, "data": {"link": "https://site.example/post"}})
        raise AssertionError(f"unexpected proxy call {payload['method']} {payload['endpoint']}")

    monkeypatch.setattr(httpx, "post", fake_post)

    from seoforge import connectors

    connector = connectors.get_connector("wordpress")
    assert type(connector) is ComposioWordPressConnector
    fix = {
        "opp_type": "fix_title_meta",
        "target_url": "https://site.example/post",
        "fix_payload": {"type": "meta_patch", "title": "T", "meta_description": "D"},
    }
    result = connector.push(fix)

    assert result.get("success") is True
    assert result["post_id"] == 5
    assert result["changes_applied"] == ["title", "excerpt/meta_description"]
    find_call = calls[0]
    assert find_call["endpoint"] == "/wp-json/wp/v2/posts"
    assert find_call["parameters"] == [  # query params ride the parameters array
        {"name": "link", "value": "https://site.example/post", "type": "query"},
        {"name": "_fields", "value": "id,link,slug", "type": "query"},
    ]
    assert "Authorization" not in json.dumps(find_call)


# ------------------------------------------------------------------ routing + status


def test_connector_routing_falls_back_without_active_account(monkeypatch):
    from seoforge import connectors
    from seoforge.config import settings

    # no key: direct transports
    monkeypatch.setattr(settings, "composio_api_key", "", raising=False)
    direct = connectors.get_connector("github")
    assert type(direct) is GitHubConnector
    assert type(connectors.get_connector("WordPress")) is WordPressConnector

    # key present but no verified ACTIVE account: still direct (honest fallback)
    _enabled(monkeypatch)
    assert type(connectors.get_connector("github")) is GitHubConnector
    assert type(connectors.get_connector("wordpress")) is WordPressConnector

    taking = connectors.get_connector("carrier-pigeon")  # unknown names always zip
    from seoforge.connectors.zip_bundle import ZipBundleConnector

    assert isinstance(taking, ZipBundleConnector)


def test_connector_routing_picks_managed_variant_when_active(monkeypatch):
    from seoforge import connectors

    _enabled(monkeypatch)
    _seed_row(status="ACTIVE")
    assert type(connectors.get_connector("github")) is ComposioGitHubConnector
    # wordpress has no ACTIVE connection yet: it stays direct
    assert type(connectors.get_connector("wordpress")) is WordPressConnector


def test_connector_status_strip_shows_managed_state(monkeypatch):
    from seoforge.dashboard import _connector_status

    _enabled(monkeypatch)
    _seed_row(status="ACTIVE")
    strip = _connector_status()
    names = [name for name, _s, _d in strip]
    assert "GitHub (Composio)" in names
    github_line = next(status for name, status, _d in strip if name == "GitHub (Composio)")
    assert "Connected" in github_line
    assert "ZIP fallback" in names

    # without the key the strip says the honest fallback thing instead
    from seoforge.config import settings

    monkeypatch.setattr(settings, "composio_api_key", "", raising=False)
    names_off = [name for name, _s, _d in _connector_status()]
    assert "GitHub (Composio)" not in names_off
    assert "ZIP fallback" in names_off


def test_migration_v12_creates_composio_accounts():
    from seoforge import db

    with db._conn() as conn:
        tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        assert "composio_accounts" in tables
        cols = {r[1] for r in conn.execute("PRAGMA table_info(composio_accounts)")}
        assert {
            "tenant_id",
            "toolkit",
            "composio_user_id",
            "session_id",
            "connected_account_id",
            "link_ref",
            "status",
        } <= cols


def test_operator_connector_uses_its_own_active_account(monkeypatch):
    from seoforge import connectors

    _enabled(monkeypatch)
    _seed_row(status="ACTIVE", connected_account_id="ca_owner")
    _seed_row(status="ACTIVE", tenant_id="t_other", link_ref="ref_other",
              composio_user_id="rankra:t_other", connected_account_id="ca_other")
    connector = connectors.get_connector("github")
    assert connector.account["connected_account_id"] == "ca_owner"


def test_unbound_tenant_cannot_run_or_deliver_operator_agent():
    from seoforge import agent, connectors, tenancy

    with tenancy.scoped("t_customer"):
        assert agent.run(refresh_crawl=True)["error"] == "site_bound_execution_required"
        assert agent.approve_fix(1)["error"] == "site_bound_delivery_required"
        with pytest.raises(ValueError, match="site_bound_delivery_required"):
            connectors.get_connector("github")
