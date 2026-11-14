"""The deploy webhook: optional secret, 200 (queued) on match, 401 on mismatch.

The background work (recrawl + agent run) is monkeypatched away so the
test never hits the network and the daemon thread stays harmless.
"""
from __future__ import annotations

import time

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client(monkeypatch):
    from seoforge import agent, crawler
    from seoforge.dashboard import app

    calls: list[str] = []

    async def fake_crawl(url):
        calls.append(f"crawl:{url}")
        return {"summary": {}}

    def fake_agent_run(**kwargs):
        calls.append(f"agent:{kwargs.get('trigger')}")
        return {"status": "no_work"}

    monkeypatch.setattr(crawler, "crawl_site", fake_crawl)
    monkeypatch.setattr(agent, "run", fake_agent_run)
    return TestClient(app), calls


def test_webhook_no_secret_configured(client, monkeypatch):
    test_client, _ = client
    monkeypatch.delenv("RANKRA_WEBHOOK_SECRET", raising=False)
    response = test_client.post("/webhook/deploy", headers={"X-Rankra-Secret": "anything"})
    assert response.status_code == 200
    assert response.json() == {"status": "queued"}


def test_webhook_wrong_secret(client, monkeypatch):
    test_client, calls = client
    monkeypatch.setenv("RANKRA_WEBHOOK_SECRET", "s3cr3t")
    response = test_client.post("/webhook/deploy", headers={"X-Rankra-Secret": "wrong"})
    assert response.status_code == 401
    assert calls == []  # nothing runs on an unauthorized webhook


def test_webhook_correct_secret(client, monkeypatch):
    test_client, calls = client
    monkeypatch.setenv("RANKRA_WEBHOOK_SECRET", "s3cr3t")
    response = test_client.post(
        "/webhook/deploy",
        headers={"X-Rankra-Secret": "s3cr3t"},
        json={"source": "vercel"},
    )
    assert response.status_code == 200
    assert response.json() == {"status": "queued"}
    # the background thread is fast (both steps are fakes); give it a beat
    deadline = time.time() + 2.0
    while ("agent:deploy_hook" not in calls) and time.time() < deadline:
        time.sleep(0.05)
    assert any(c.startswith("crawl:") for c in calls)
    assert "agent:deploy_hook" in calls
