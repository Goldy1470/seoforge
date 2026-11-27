import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordProductEvent } from "./product-events";

describe("first-party pilot events", () => {
  it("writes a tenant-scoped idempotent event with an org and timestamp managed by Supabase", async () => {
    const upsert = vi.fn(async () => ({ error: null }));
    const db = { from: vi.fn(() => ({ upsert })) } as unknown as SupabaseClient;
    await recordProductEvent(db, { orgId: "org_123", siteId: "site_1", event: "site_connected", idempotencyKey: "site-connected:site_1" });
    expect(db.from).toHaveBeenCalledWith("product_events");
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ org_id: "org_123", site_id: "site_1", event_name: "site_connected" }),
      { onConflict: "org_id,idempotency_key", ignoreDuplicates: true });
  });
});
