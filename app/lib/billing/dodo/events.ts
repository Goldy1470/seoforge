import { z } from "zod";

export const dodoEventSchema = z.object({
  type: z.string(),
  timestamp: z.string().optional(),
  data: z.record(z.string(), z.unknown()),
});

export type DodoEvent = z.infer<typeof dodoEventSchema>;

export function mapDodoStatus(eventType: string, data: Record<string, unknown>): string {
  const status = typeof data.status === "string" ? data.status : null;
  if (status) return status;
  const map: Record<string, string> = {
    "subscription.active": "active",
    "subscription.renewed": "active",
    "subscription.past_due": "past_due",
    "subscription.on_hold": "on_hold",
    "subscription.cancelled": "canceled",
    "subscription.canceled": "canceled",
    "subscription.failed": "canceled",
    "subscription.expired": "canceled",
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
