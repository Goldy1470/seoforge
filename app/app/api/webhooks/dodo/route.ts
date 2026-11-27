import { createServiceClient } from "@/lib/db/client";
import { verifyDodoWebhook } from "@/lib/billing/dodo/verify";
import { dodoEventSchema } from "@/lib/billing/dodo/events";
import { applyDodoWebhookEvent } from "@/lib/billing/sync";
import { createMemorySubscriptionStore } from "@/lib/billing/subscriptions";
import { recordProductEvent } from "@/lib/analytics/product-events";

const memory = createMemorySubscriptionStore();

export async function POST(req: Request) {
  const raw = await req.text();
  const secret = process.env.DODO_PAYMENTS_WEBHOOK_KEY;
  if (!secret) return new Response("Webhook not configured", { status: 503 });

  const verified = verifyDodoWebhook(
    raw,
    {
      webhookId: req.headers.get("webhook-id") ?? "",
      webhookTimestamp: req.headers.get("webhook-timestamp") ?? "",
      webhookSignature: req.headers.get("webhook-signature") ?? "",
    },
    secret,
  );
  if (!verified.ok) return new Response("Unauthorized", { status: 401 });

  let decoded: unknown;
  try { decoded = JSON.parse(raw); } catch { return new Response("Bad payload", { status: 400 }); }
  const parsed = dodoEventSchema.safeParse(decoded);
  if (!parsed.success) return new Response("Bad payload", { status: 400 });

  const event = parsed.data;
  const eventId = req.headers.get("webhook-id")?.trim() || event.id;
  if (!eventId) return new Response("Missing event id", { status: 400 });
  const supa = createServiceClient();
  if (supa) {
    const store = createMemorySubscriptionStore();
    const result = await applyDodoWebhookEvent(store, event, eventId);
    if (!result.applied && result.reason !== "duplicate_event") {
      return Response.json({ error: result.reason }, { status: 400 });
    }
    if (result.reason === "duplicate_event") return new Response("ok");
    if (!result.orgId) return new Response("Unable to map subscription event", { status: 400 });
    const row = await store.get(result.orgId);
    if (!row) return new Response("Unable to map subscription event", { status: 400 });
    const { data, error } = await supa.rpc("apply_dodo_subscription_event", {
      p_event_id: eventId,
      p_event_type: event.type,
      p_org_id: row.orgId,
      p_plan_id: row.planId,
      p_status: row.status,
      p_external_id: row.externalId ?? null,
      p_customer_id: row.customerId ?? null,
      p_cancel_at_period_end: row.cancelAtPeriodEnd ?? null,
      p_period_end: row.currentPeriodEnd ?? null,
    });
    if (error) return new Response("Could not apply subscription event", { status: 500 });
    if (data === false) return Response.json({ ok: true, replay: true });
    if (row.status === "active") {
      try { await recordProductEvent(supa, { orgId: row.orgId, event: "subscription_started", idempotencyKey: `subscription-started:${row.orgId}` }); } catch { /* billing state is already committed */ }
    } else if (row.status === "cancelled") {
      try { await recordProductEvent(supa, { orgId: row.orgId, event: "subscription_cancelled", idempotencyKey: `subscription-cancelled:${eventId}` }); } catch { /* billing state is already committed */ }
    }
    return Response.json({ ok: true, replay: false });
  }

  const result = await applyDodoWebhookEvent(memory, event, eventId);
  if (!result.applied && result.reason !== "duplicate_event") return Response.json({ error: result.reason }, { status: 400 });
  return new Response("ok");
}
