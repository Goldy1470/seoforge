"""The credit ledger: paid plans are allotted monthly credits by their
Dodo payment, spends are atomic, and no seat can overdraw its window."""
import pytest

from seoforge import tenants
from seoforge.dashboard import _dodo_activate, credits_console


def _agent_tenant(email: str = "agent@example.com") -> dict:
    return tenants.create_tenant(
        name=email, plan="agent", status="active",
        notes=f"dodo_subscription_id=sub_credits dodo_email={email}",
    )


def test_plan_credit_allotments_are_the_pricing_vocabulary():
    assert tenants.PLAN_CREDITS == {"owner": None, "customer": 0, "monitor": 4, "agent": 12}
    assert tenants.credit_allowance("agent") == 12
    assert tenants.credit_allowance("owner") is None


def test_grant_is_idempotent_by_ref():
    tenant = _agent_tenant()
    first = tenants.grant_credits(tenant["id"], 12, reason="dodo:subscription.active")
    assert first["granted"] == 12
    again = tenants.grant_credits(tenant["id"], 12, reason="dodo:subscription.renewed")
    assert again.get("duplicate") is True and again["granted"] is None
    # the ledger stays append-only but the window is credited exactly once
    assert tenants.credit_granted(tenant["id"], first["month"]) == 12


def test_payment_events_grant_once_per_month():
    tenant = _dodo_activate("agent", "paid@example.com", subscription_id="sub_pay")
    assert tenant["status"] == "active"
    balance = tenants.credit_balance(tenant["activated"])
    assert balance["allowance"] == 12 and balance["granted"] == 12
    # a renewed / payment.succeeded replay lands in the same window: no top-up
    for kind in ("subscription.renewed", "payment.succeeded"):
        _dodo_activate("agent", "paid@example.com", subscription_id="sub_pay", trigger=kind)
    assert tenants.credit_granted(tenant["activated"], balance["month"]) == 12


def test_renewal_next_month_grants_a_fresh_window():
    tenant = _agent_tenant()
    tenants.grant_credits(tenant["id"], 12, month="2026-10", reason="dodo")
    renewed = tenants.grant_credits(tenant["id"], 12, month="2026-11", reason="dodo")
    assert renewed["granted"] == 12
    assert tenants.credit_balance(tenant["id"], "2026-11")["granted"] == 12


def test_lazy_allowance_respects_the_gate():
    tenant = tenants.create_tenant(name="monitor@example.com", plan="monitor", status="active")
    fallback = tenants.ensure_monthly_credits(tenant)
    assert fallback["granted"] == 4  # a delayed webhook must not lock the seat out
    tenants.set_status(tenant["id"], "churned")
    closed = tenants.ensure_monthly_credits(tenants.get_tenant(tenant["id"]))
    assert closed["granted"] == 0 and closed["reason"].startswith("gate_")
    assert tenants.credit_granted(tenant["id"], tenants.now()[:7]) == 4


def test_spend_atomically_exhausts_the_window():
    tenant = _agent_tenant()
    spent = [tenants.spend_credit(tenant, reason="agent_run") for _ in range(12)]
    assert all(s["spent"] is True for s in spent)
    exhausted = tenants.spend_credit(tenant)
    assert exhausted["spent"] is False and exhausted["error"] == "no_credits"
    balance = tenants.credit_balance(tenant["id"])
    assert (balance["granted"], balance["used"], balance["remaining"]) == (12, 12, 0)


def test_owner_is_unmetered_and_free_tier_gets_no_credits():
    owner = tenants.ensure_owner()
    assert tenants.spend_credit(owner)["unmetered"] is True
    free = tenants.create_tenant(name="free@example.com", plan="customer", status="active")
    assert tenants.ensure_monthly_credits(free)["reason"] == "unmetered_or_free"
    assert tenants.spend_credit(free)["error"] == "no_credits"


def test_console_renders_the_ledger_per_seat():
    _dodo_activate("agent", "ledger@example.com", subscription_id="sub_ledger")
    body = credits_console()
    assert "Credits" in body and "ledger@example.com" in body
    assert "<td>agent</td>" in body and "<td>active</td>" in body
