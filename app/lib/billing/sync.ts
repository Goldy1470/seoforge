import { mapDodoStatus, orgIdFromEvent, planIdFromEvent, externalIdFromEvent, customerIdFromEvent, type DodoEvent } from "./dodo/events";
import type { SubscriptionStore } from "./subscriptions";

export async function applyDodoWebhookEvent(store: SubscriptionStore, event: DodoEvent, eventId: string) {
  const orgId = orgIdFromEvent(event.data);
  if (!orgId) return { applied: false as const, reason: "missing_org" };
  const planId = planIdFromEvent(event.data) ?? "starter";
  if (!eventId.trim()) return { applied: false as const, reason: "missing_event_id" };
  const status = mapDodoStatus(event.type, event.data);
  const periodEnd =
    typeof event.data.next_billing_date === "string"
      ? event.data.next_billing_date
      : typeof event.data.current_period_end === "string"
        ? event.data.current_period_end
        : null;
  const applied = await store.applyWebhook(eventId, {
    orgId,
    planId,
    status,
    externalId: externalIdFromEvent(event.data),
    customerId: customerIdFromEvent(event.data),
    ...(typeof event.data.cancel_at_next_billing_date === "boolean" ? { cancelAtPeriodEnd: event.data.cancel_at_next_billing_date } : {}),
    currentPeriodEnd: periodEnd,
  });
  return applied
    ? { applied: true as const, orgId, status }
    : { applied: false as const, reason: "duplicate_event", orgId, status };
}
