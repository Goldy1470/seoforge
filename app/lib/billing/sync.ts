import { mapDodoStatus, orgIdFromEvent, planIdFromEvent, externalIdFromEvent, type DodoEvent } from "./dodo/events";
import type { SubscriptionStore } from "./subscriptions";

export async function applyDodoWebhookEvent(store: SubscriptionStore, event: DodoEvent) {
  const orgId = orgIdFromEvent(event.data);
  if (!orgId) return { applied: false as const, reason: "missing_org" };
  const planId = planIdFromEvent(event.data) ?? "starter";
  const status = mapDodoStatus(event.type, event.data);
  const periodEnd =
    typeof event.data.next_billing_date === "string"
      ? event.data.next_billing_date
      : typeof event.data.current_period_end === "string"
        ? event.data.current_period_end
        : null;
  await store.upsert({
    orgId,
    planId,
    status,
    externalId: externalIdFromEvent(event.data),
    currentPeriodEnd: periodEnd,
  });
  return { applied: true as const, orgId, status };
}
