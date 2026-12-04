import { z } from "zod";

export const dodoEventSchema = z.object({
  type: z.string(),
  id: z.string().optional(),
  timestamp: z.string().optional(),
  data: z.record(z.string(), z.unknown()),
});

export type DodoEvent = z.infer<typeof dodoEventSchema>;

export function mapDodoStatus(eventType: string, data: Record<string, unknown>): string {
  const status = typeof data.status === "string" ? data.status.toLowerCase() : null;
  if (status === "cancelled" || status === "canceled") return "cancelled";
  if (status === "active" || status === "past_due" || status === "trialing") return status;
  const map: Record<string, string> = {
    "subscription.active": "active",
    "subscription.renewed": "active",
    "subscription.past_due": "past_due",
    "subscription.on_hold": "on_hold",
    "subscription.cancelled": "cancelled",
    "subscription.canceled": "cancelled",
    "subscription.failed": "cancelled",
    "subscription.expired": "cancelled",
  };
  return map[eventType] ?? "unknown";
}

export function orgIdFromEvent(data: Record<string, unknown>): string | null {
  const meta = data.metadata;
  if (meta && typeof meta === "object" && meta !== null) {
    const orgId = (meta as Record<string, unknown>).org_id;
    if (typeof orgId === "string" && orgId.trim()) return orgId.trim();
  }
  if (typeof data.org_id === "string") return data.org_id;
  return null;
}

export function planIdFromEvent(data: Record<string, unknown>): string | null {
  const meta = data.metadata;
  if (meta && typeof meta === "object" && meta !== null) {
    const plan = (meta as Record<string, unknown>).plan_id;
    if (typeof plan === "string" && plan.trim()) return plan.trim();
  }
  if (typeof data.plan_id === "string") return data.plan_id;
  return null;
}

export function externalIdFromEvent(data: Record<string, unknown>): string | null {
  const id = data.subscription_id ?? data.id;
  return typeof id === "string" ? id : null;
}

export function customerIdFromEvent(data: Record<string, unknown>): string | null {
  const customer = data.customer;
  if (customer && typeof customer === "object" && !Array.isArray(customer)) {
    const id = (customer as Record<string, unknown>).customer_id ?? (customer as Record<string, unknown>).id;
    if (typeof id === "string" && id) return id;
  }
  return typeof data.customer_id === "string" ? data.customer_id : null;
}
