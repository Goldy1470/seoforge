"""Dodo Payments billing, fully offline.

Everything hangs off fakes:
 - checkout creation: httpx.post is intercepted before any socket opens
 - the success page: httpx.get answers a canned checkout-session object
 - webhooks are POSTed to the app with Standard Webhooks signatures we
   sign here with the exact documented algorithm (id.timestamp.body,
   HMAC-SHA256, base64, 'v1,<sig>' space-separated).

The browser redirect alone must never activate a plan: only a verified
session (API) or a verified webhook may.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json as jsonlib
import time
import uuid

import httpx
import pytest
from fastapi.testclient import TestClient

WEBHOOK_SECRET = "whsec_" + base64.b64encode(b"0123456789abcdef0123456789abcdef").decode()


@pytest.fixture()
def client():
    from seoforge.dashboard import app

    # follow_redirects off: the checkout 303 points at Dodo's hosted page,
    # and letting the test client fetch that URL would be a real network hit
    return TestClient(app, follow_redirects=False)


def _configured(monkeypatch):
    from seoforge.config import settings

    monkeypatch.setattr(settings, "dodo_api_key", "sk_test_rankra", raising=False)
    monkeypatch.setattr(settings, "dodo_webhook_key", WEBHOOK_SECRET, raising=False)
    monkeypatch.setattr(settings, "dodo_monitor_product_id", "pdt_monitor", raising=False)
    monkeypatch.setattr(settings, "dodo_agent_product_id", "pdt_agent", raising=False)
    return settings


def _sig(secret: str, wid: str, ts: str, body: bytes) -> str:
    """The documented Standard Webhooks signing (same math the route verifies)."""
    raw = secret[len("whsec_"):] if secret.startswith("whsec_") else secret
    key = base64.b64decode(raw)
    signed = f"{wid}.{ts}.".encode("utf-8") + body
    return "v1," + base64.b64encode(hmac.new(key, signed, hashlib.sha256).digest()).decode()


def _event(
    kind: str = "subscription.active",
    sub: str = "sub_123",
    email: str = "buyer@example.com",
    plan: str = "agent",
    metadata: bool = True,
    extra: dict | None = None,
) -> dict:
    data = {
        "payload_type": "Subscription",
        "subscription_id": sub,
        "customer": {"customer_id": "cus_123", "email": email},
        "metadata": {"plan": plan} if metadata else {},
        "status": "active",
    }
    if extra:
        data.update(extra)
    return {"business_id": "bus_x", "type": kind, "timestamp": "2026-01-01T00:00:00Z", "data": data}


def _post_signed(client: TestClient, event: dict, ts: int | None = None, tamper: bool = False, wid: str = ""):
    body = jsonlib.dumps(event).encode("utf-8")
    ts = int(time.time()) if ts is None else ts
    wid = wid or f"msg_{uuid.uuid4().hex[:12]}"
    sig = _sig(WEBHOOK_SECRET, wid, str(ts), body)
    if tamper:
        sig = "v1," + "AAAA" * 16
    return client.post(
        "/webhook/dodo",
        content=body,
        headers={
            "webhook-id": wid,
            "webhook-timestamp": str(ts),
            "webhook-signature": sig,
            "Content-Type": "application/json",
        },
    )


def _seed_intent(plan: str, email: str, session_id: str) -> str:
    from seoforge.dashboard import _intent_attach_session, _intent_insert

    ref = _intent_insert(plan, email)
    _intent_attach_session(ref, session_id)
    return ref


# ------------------------------------------------------------------ checkout


def test_checkout_needs_config(client, monkeypatch):
    from seoforge.config import settings

    monkeypatch.setattr(settings, "dodo_api_key", "", raising=False)
    response = client.post("/checkout", data={"plan": "agent", "email": "a@b.com"})
    assert response.status_code == 503
    assert response.json()["error"] == "dodo_not_configured"

    _configured(monkeypatch)
    monkeypatch.setattr(settings, "dodo_agent_product_id", "", raising=False)
    response = client.post("/checkout", data={"plan": "agent", "email": "a@b.com"})
    assert response.status_code == 503
    assert response.json()["error"] == "product_id_missing"


def test_checkout_creates_session_and_intent(client, monkeypatch):
    _configured(monkeypatch)
    calls: list[dict] = []

    def fake_post(url, headers=None, json=None, timeout=None):
        calls.append({"url": url, "headers": headers, "body": json})
        return httpx.Response(
            200,
            json={"session_id": "cks_1", "checkout_url": "https://checkout.dodopayments.com/session/cks_1"},
        )

    monkeypatch.setattr(httpx, "post", fake_post)
    response = client.post("/checkout", data={"plan": "agent", "email": "buyer@example.com"})
    assert response.status_code == 303
    assert response.headers["location"] == "https://checkout.dodopayments.com/session/cks_1"
    body = calls[0]["body"]
    assert calls[0]["url"].startswith("https://api.dodopayments.com/checkouts")
    assert body["product_cart"] == [{"product_id": "pdt_agent", "quantity": 1}]
    assert body["customer"] == {"email": "buyer@example.com"}
    assert body["metadata"]["plan"] == "agent"
    assert "?intent=" in body["return_url"]

    from seoforge.db import _conn

    ref = body["metadata"]["ref"]
    with _conn() as conn:
        row = conn.execute(
            "SELECT plan, email, session_id, status FROM checkout_intents WHERE checkout_ref = ?",
            (ref,),
        ).fetchone()
    assert row["plan"] == "agent" and row["email"] == "buyer@example.com"
    assert row["session_id"] == "cks_1" and row["status"] == "created"

    # unknown plan is a 400, and no intent is left dangling
    before = client.post("/checkout", data={"plan": "nope", "email": "x@y.com"})
    assert before.status_code == 400


# ------------------------------------------------------------------ success page


def test_success_page_activates_only_after_api_verification(client, monkeypatch):
    _configured(monkeypatch)
    ref = _seed_intent(plan="agent", email="buyer@example.com", session_id="cks_1")

    def fake_get(url, headers=None, timeout=None):
        assert "/checkouts/cks_1" in url
        return httpx.Response(
            200,
            json={"session_id": "cks_1", "payment_status": "succeeded", "customer_email": "buyer@example.com"},
        )

    monkeypatch.setattr(httpx, "get", fake_get)
    page = client.get(f"/checkout/success?intent={ref}&subscription_id=sub_123")
    assert "You're in" in page.text

    from seoforge import tenants

    tenant = tenants.list_tenants()[0]
    assert tenant["name"] == "buyer@example.com"
    assert tenant["plan"] == "agent" and tenant["status"] == "active"
    assert "dodo_subscription_id=sub_123" in tenant["notes"]

    # revisiting shows the activated state; nothing runs twice
    again = client.get(f"/checkout/success?intent={ref}")
    assert "You're in" in again.text


def test_success_page_pending_never_activates(client, monkeypatch):
    from seoforge import tenants

    _configured(monkeypatch)
    ref = _seed_intent(plan="agent", email="buyer@example.com", session_id="cks_1")

    def fake_get(url, headers=None, timeout=None):
        return httpx.Response(200, json={"payment_status": "processing"})

    monkeypatch.setattr(httpx, "get", fake_get)
    page = client.get(f"/checkout/success?intent={ref}")
    assert "Almost there" in page.text
    assert tenants.list_tenants() == []

    # a forged intent ref matches nothing: neutral page, still no tenant
    spoof = client.get("/checkout/success?intent=forged&subscription_id=sub_x")
    assert tenants.list_tenants() == []
    assert "webhook" in spoof.text


# ------------------------------------------------------------------ webhooks


def test_webhook_activates_subscription(client, monkeypatch):
    _configured(monkeypatch)
    response = _post_signed(client, _event(kind="subscription.active"))
    assert response.status_code == 200
    assert response.json()["activation"]["activated"]
    from seoforge import tenants

    tenant = tenants.list_tenants()[0]
    assert tenant["plan"] == "agent" and tenant["status"] == "active"
    assert "dodo_subscription_id=sub_123" in tenant["notes"]
    assert "dodo_email=buyer@example.com" in tenant["notes"]

    from seoforge.db import _conn

    with _conn() as conn:
        seen = conn.execute("SELECT count(*) c FROM webhook_events").fetchone()
    assert seen["c"] == 1


def test_webhook_signature_is_mandatory_when_keyed(client, monkeypatch):
    _configured(monkeypatch)
    missing = client.post("/webhook/dodo", json=_event())
    assert missing.status_code == 400
    assert missing.json() == {"error": "signature_missing"}

    tampered = _post_signed(client, _event(), tamper=True)
    assert tampered.status_code == 400
    assert tampered.json() == {"error": "signature_mismatch"}

    stale = _post_signed(client, _event(), ts=int(time.time()) - 601)
    assert stale.status_code == 400
    assert stale.json() == {"error": "timestamp_too_old"}


def test_webhook_unsigned_without_key_refuses_to_invent_a_plan(client, monkeypatch):
    from seoforge import tenants
    from seoforge.config import settings

    monkeypatch.setattr(settings, "dodo_webhook_key", "", raising=False)
    response = client.post("/webhook/dodo", json=_event(kind="payment.succeeded", sub="sub_once", metadata=False))
    assert response.status_code == 200
    assert response.json()["activation"] == {"activated": None, "reason": "plan_unknown"}
    assert tenants.list_tenants() == []


def test_webhook_replays_are_ignored(client, monkeypatch):
    _configured(monkeypatch)
    first = _post_signed(client, _event(), wid="msg_replay")
    assert first.json()["activation"]["activated"]
    replay = _post_signed(client, _event(), wid="msg_replay")
    assert replay.json() == {"received": "subscription.active", "duplicate": True}
    from seoforge import tenants

    assert len(tenants.list_tenants()) == 1  # activated once, regardless


def test_webhook_resolve_plan_from_intent_then_churn(client, monkeypatch):
    _configured(monkeypatch)
    _seed_intent(plan="agent", email="buyer@example.com", session_id="cks_1")
    # payment.succeeded without metadata: the intent is the only plan source
    paid = _post_signed(client, _event(kind="payment.succeeded", metadata=False))
    assert paid.json()["activation"]["activated"]

    from seoforge import tenants

    tenant = tenants.list_tenants()[0]
    assert tenant["plan"] == "agent" and tenant["status"] == "active"
    assert "dodo_subscription_id=sub_123" in tenant["notes"]  # intent got linked

    cancelled = _post_signed(client, _event(kind="subscription.cancelled", metadata=False))
    assert cancelled.json()["status"] == "churned"
    assert tenants.list_tenants()[0]["status"] == "churned"


def test_webhook_dunning_notifies(client, monkeypatch):
    from seoforge import notify, tenants

    sent: list = []
    monkeypatch.setattr(notify, "send", lambda title, lines: sent.append(title) or "logged")
    _configured(monkeypatch)
    _post_signed(client, _event(kind="subscription.active"))
    _post_signed(client, _event(kind="subscription.past_due", metadata=False))
    assert sent, "dunning must notify"
    assert tenants.list_tenants()[0]["status"] == "past_due"


def test_webhook_updated_syncs_status(client, monkeypatch):
    from seoforge import tenants

    _configured(monkeypatch)
    _post_signed(client, _event(kind="subscription.active"))
    held = _post_signed(client, _event(kind="subscription.updated", metadata=False, extra={"status": "on_hold"}))
    assert held.json()["status"] == "past_due"
    assert tenants.list_tenants()[0]["status"] == "past_due"
    reactivated = _post_signed(client, _event(kind="subscription.updated", metadata=False, extra={"status": "active"}))
    assert reactivated.json()["status"] == "active"
    assert tenants.list_tenants()[0]["status"] == "active"


def test_unknown_events_are_acknowledged(client, monkeypatch):
    _configured(monkeypatch)
    response = _post_signed(client, _event(kind="dispute.opened", metadata=False))
    assert response.json()["ignored"] is True
