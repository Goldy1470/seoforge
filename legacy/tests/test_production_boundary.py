from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from seoforge import access, dashboard, store, tenants


@pytest.fixture
def hosted(monkeypatch):
    monkeypatch.setenv("SEOFORGE_DEPLOYMENT_MODE", "hosted")
    monkeypatch.setenv("SEOFORGE_OPERATOR_TOKEN", "operator-test-secret-" + "x" * 32)
    return TestClient(dashboard.app)


@pytest.mark.parametrize("path", ["/console", "/reports/1", "/export/bundle", "/leads", "/bots/connections", "/docs", "/openapi.json"])
def test_operator_reads_are_private_in_hosted_mode(hosted, path):
    assert hosted.get(path).status_code == 401


def test_operator_writes_are_private(hosted):
    assert hosted.post("/run/autopilot").status_code == 401
    assert hosted.post("/scan", data={"url": "example.com", "email": "a@example.com"}).status_code == 503


def test_hosted_mode_requires_configured_operator_secret(hosted, monkeypatch):
    monkeypatch.delenv("SEOFORGE_OPERATOR_TOKEN")
    assert hosted.get("/").status_code == 503
    monkeypatch.setenv("SEOFORGE_OPERATOR_TOKEN", "too-short")
    assert hosted.get("/").status_code == 503


def test_marketing_public_but_tenant_key_cannot_enter_operator_console(hosted):
    assert hosted.get("/").status_code == 200
    assert hosted.get("/api/v1/whoami").status_code == 401
    tenant = tenants.create_tenant("customer")
    key = tenants.issue_key(tenant["id"])
    assert hosted.get("/console", headers={"Authorization": "Bearer " + key["secret"]}).status_code == 401
    assert hosted.get("/api/v1/whoami", headers={"Authorization": "Bearer " + key["secret"]}).status_code == 200


def test_operator_token_and_invalid_mode(hosted, monkeypatch):
    secret = "operator-test-secret-" + "x" * 32
    assert hosted.get("/openapi.json", headers={"Authorization": "Bearer " + secret}).status_code == 200
    monkeypatch.setenv("SEOFORGE_DEPLOYMENT_MODE", "hostedd")
    assert hosted.get("/").status_code == 503


def test_atomic_reservation_caps_concurrent_connections(tmp_path):
    path = str(tmp_path / "quota.db")
    with store.Directory.open(path):
        pass
    def reserve(_):
        with store.Directory.open(path) as directory:
            return directory.reserve_usage("customer", "2026-10", "requests", 1, 3)
    with ThreadPoolExecutor(max_workers=8) as executor:
        admitted = list(executor.map(reserve, range(24)))
    assert sum(admitted) == 3
    with store.Directory.open(path) as directory:
        assert directory.query_one("SELECT value FROM usage")["value"] == 3


def test_failed_engine_releases_quota_and_hides_exception(monkeypatch):
    monkeypatch.setenv("SEOFORGE_DEPLOYMENT_MODE", "local")
    tenant = tenants.create_tenant("failed-engine")
    key = tenants.issue_key(tenant["id"])
    def fail():
        raise RuntimeError("secret-provider-key")
    monkeypatch.setitem(dashboard._V1_RUNS, "opps", fail)
    response = TestClient(dashboard.app).post("/api/v1/run/opps", headers={"Authorization": "Bearer " + key["secret"]})
    assert response.status_code == 500 and "secret-provider-key" not in response.text
    assert tenants.usage(tenant["id"])["requests"] == 0


def test_incomplete_engine_is_not_success_or_charged(monkeypatch):
    monkeypatch.setenv("SEOFORGE_DEPLOYMENT_MODE", "local")
    tenant = tenants.create_tenant("incomplete-engine")
    key = tenants.issue_key(tenant["id"])
    monkeypatch.setitem(dashboard._V1_RUNS, "opps", lambda: {"status": "incomplete"})
    response = TestClient(dashboard.app).post("/api/v1/run/opps", headers={"Authorization": "Bearer " + key["secret"]})
    assert response.status_code == 502
    assert tenants.usage(tenant["id"])["requests"] == 0


def test_reservation_refund_uses_original_month(monkeypatch):
    tenant = tenants.create_tenant("rollover")
    monkeypatch.setattr(tenants, "now", lambda: "2026-10-31T23:59:59+00:00")
    reservation = tenants.reserve_request(tenant)
    monkeypatch.setattr(tenants, "now", lambda: "2026-11-01T00:00:01+00:00")
    tenants.release_request(reservation)
    assert tenants.usage(tenant["id"], "2026-10")["requests"] == 0
    assert "requests" not in tenants.usage(tenant["id"], "2026-11")


def test_unknown_plan_cannot_become_unmetered():
    assert tenants.gate({"status": "active", "plan": "deleted-plan"})["gate"] == "closed"


def test_request_logs_use_route_template_and_omit_secrets(hosted, caplog):
    import logging
    with caplog.at_level(logging.INFO, logger="rankra.requests"):
        response = hosted.get("/reports/private-id?token=private-query", headers={"Authorization": "Bearer private-header"})
    assert response.status_code == 401
    assert len(response.headers["X-Request-ID"]) == 32
    assert "private-query" not in caplog.text and "private-header" not in caplog.text
    assert "private-id" not in caplog.text


def test_postgres_dict_rows_are_not_returned_as_column_names():
    class Cursor:
        description = [type("Column", (), {"name": "name"})()]
        def __enter__(self): return self
        def __exit__(self, *args): pass
        def execute(self, *args): pass
        def fetchall(self): return [{"name": "Acme"}]
    class Connection:
        def cursor(self): return Cursor()
    directory = store.Directory("postgresql://unused")
    directory._conn = Connection()
    assert directory.query("SELECT name FROM tenants") == [{"name": "Acme"}]


def test_postgres_connection_error_does_not_fall_back_to_other_driver(monkeypatch):
    import sys
    import types
    def fail(*args, **kwargs):
        raise RuntimeError("connection unavailable")
    fake = types.ModuleType("psycopg")
    fake.connect = fail
    rows = types.ModuleType("psycopg.rows")
    rows.dict_row = object()
    monkeypatch.setitem(sys.modules, "psycopg", fake)
    monkeypatch.setitem(sys.modules, "psycopg.rows", rows)
    with pytest.raises(RuntimeError, match="connection unavailable"):
        store.Directory.open("postgresql://unused")
