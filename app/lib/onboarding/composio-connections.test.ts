import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { findActiveComposioAccount, recordGoogleConnection } from "./composio-connections";

describe("Composio OAuth verification", () => {
  it("accepts only an active account for the current org and auth config", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ items: [
      { id: "wrong-user", user_id: "other", status: "ACTIVE", auth_config: { id: "auth-gsc" } },
      { id: "wrong-config", user_id: "org-1", status: "ACTIVE", auth_config: { id: "auth-other" } },
      { id: "right", user_id: "org-1", status: "ACTIVE", auth_config: { id: "auth-gsc" } },
    ] }), { status: 200 }));
    const account = await findActiveComposioAccount({ apiKey: "staging-key", userId: "org-1", authConfigId: "auth-gsc" }, fetcher);
    expect(account?.id).toBe("right");
    const url = String(fetcher.mock.calls[0]?.[0]);
    expect(url).toContain("user_ids=org-1");
    expect(url).toContain("auth_config_ids=auth-gsc");
    expect(fetcher.mock.calls[0]?.[1]?.headers).toEqual({ "x-api-key": "staging-key" });
  });

  it("records the GSC connection before emitting its idempotent product event", async () => {
    const writes: Array<{ table: string; row: Record<string, unknown>; options: Record<string, unknown> }> = [];
    const db = { from: (table: string) => ({ upsert: async (row: Record<string, unknown>, options: Record<string, unknown>) => {
      writes.push({ table, row, options }); return { error: null };
    } }) } as unknown as SupabaseClient;
    await recordGoogleConnection({ db, orgId: "org-1", siteId: "site-1", connectorType: "gsc", accountId: "ca-1" });
    expect(writes.map((write) => write.table)).toEqual(["site_connections", "product_events"]);
    expect(writes[0]?.row).toMatchObject({ org_id: "org-1", site_id: "site-1", connector_type: "gsc", status: "active" });
    expect(writes[1]?.row).toMatchObject({ org_id: "org-1", site_id: "site-1", event_name: "gsc_connected", idempotency_key: "gsc-connected:site-1:ca-1" });
  });
});
