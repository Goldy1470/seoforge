import type { SupabaseClient } from "@supabase/supabase-js";

export type ComposioAccount = { id: string; user_id: string; status: string; auth_config?: { id?: string } };
type ComposioListResponse = { items?: ComposioAccount[] };

export async function findActiveComposioAccount(input: { apiKey: string; userId: string; authConfigId: string }, fetcher: typeof fetch = fetch): Promise<ComposioAccount | null> {
  const url = new URL("https://backend.composio.dev/api/v3.1/connected_accounts");
  url.searchParams.set("user_ids", input.userId);
  url.searchParams.set("auth_config_ids", input.authConfigId);
  url.searchParams.set("statuses", "ACTIVE");
  url.searchParams.set("limit", "100");
  const response = await fetcher(url, { headers: { "x-api-key": input.apiKey }, cache: "no-store" });
  if (!response.ok) throw new Error(`Composio account verification failed (${response.status}).`);
  const payload = await response.json() as ComposioListResponse;
  return (payload.items ?? []).find((item) => item.user_id === input.userId && item.status === "ACTIVE" && item.auth_config?.id === input.authConfigId) ?? null;
}

export async function recordGoogleConnection(input: { db: SupabaseClient; orgId: string; siteId: string; connectorType: "gsc" | "ga4"; accountId: string }) {
  const { error } = await input.db.from("site_connections").upsert({ org_id: input.orgId, site_id: input.siteId,
    connector_type: input.connectorType, status: "active", vault_secret_id: null }, { onConflict: "site_id,connector_type" });
  if (error) throw new Error("Could not save the Google connection.");
  if (input.connectorType === "gsc") {
    const { recordProductEvent } = await import("@/lib/analytics/product-events");
    await recordProductEvent(input.db, { orgId: input.orgId, siteId: input.siteId, event: "gsc_connected",
      idempotencyKey: `gsc-connected:${input.siteId}:${input.accountId}` });
  }
}
