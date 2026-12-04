import type { SupabaseClient } from "@supabase/supabase-js";
import { requireOrgId } from "@/lib/db/scope";

export type ProductEventName = "signed_up" | "site_connected" | "gsc_connected" | "first_preview_ready" | "first_change_applied" | "approval_decided" | "change_undone" | "subscription_started" | "subscription_cancelled";

/** Idempotent, first-party analytics. Callers supply a stable action key; all writes carry the org scope. */
export async function recordProductEvent(db: SupabaseClient, input: {
  orgId: string; siteId?: string | null; userId?: string | null; event: ProductEventName; idempotencyKey: string; properties?: Record<string, unknown>;
}) {
  const orgId = requireOrgId({ orgId: input.orgId });
  const { error } = await db.from("product_events").upsert({
    org_id: orgId, site_id: input.siteId ?? null, user_id: input.userId ?? null,
    event_name: input.event, idempotency_key: input.idempotencyKey, properties: input.properties ?? {},
  }, { onConflict: "org_id,idempotency_key", ignoreDuplicates: true });
  if (error) throw new Error("Could not record pilot event");
}
