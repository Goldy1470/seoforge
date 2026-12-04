import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadSiteContext } from "./context";

function fakeClient() {
  const scoped: Array<{ table: string; filters: Array<[string, unknown]> }> = [];
  const data: Record<string, Record<string, unknown>[]> = {
    sites: [{ id: "site_1", org_id: "org_1", url: "https://example.test/", platform: "wordpress", status: "active", settings: { autonomy: "auto_low", protected_paths: ["/account"], topics_to_avoid: ["medical"], brand_voice_notes: "Friendly", business_description: "Local home repairs", services: ["Roof repair"], locations: ["Chennai"], important_pages: ["https://example.test/services"], competitors: ["rival.test"], tracked_questions: ["Who repairs roofs?"], weekly_change_cap: 7, dry_run: false }, created_at: "2026-01-01T00:00:00Z" }],
    subscriptions: [{ org_id: "org_1", plan_id: "pro", status: "active", created_at: "2026-01-02T00:00:00Z" }],
    plans: [{ id: "pro", limits: { pages_fetched: 2000, changes_per_week: 120, data_spend_micro: 8000 } }],
    site_connections: [
      { id: "cms", org_id: "org_1", site_id: "site_1", connector_type: "wordpress", vault_secret_id: "vault_secret", status: "active", created_at: "2026-01-01T00:00:00Z" },
      { id: "gsc", org_id: "org_1", site_id: "site_1", connector_type: "gsc", vault_secret_id: null, status: "active", created_at: "2026-01-01T00:00:00Z" },
    ],
  };
  const client = {
    from(table: string) {
      const filters: Array<[string, unknown]> = [];
      const query = {
        select: () => query,
        eq: (key: string, value: unknown) => { filters.push([key, value]); return query; },
        in: (key: string, values: unknown[]) => { filters.push([key, values]); return query; },
        order: () => query,
        limit: () => query,
        maybeSingle: async () => {
          scoped.push({ table, filters: [...filters] });
          return { data: data[table]?.find((row) => filters.every(([key, value]) => row[key] === value)) ?? null, error: null };
        },
        then: (resolve: (result: { data: unknown; error: null }) => unknown) => {
          scoped.push({ table, filters: [...filters] });
          const rows = data[table]?.filter((row) => filters.every(([key, value]) => Array.isArray(value) ? value.includes(row[key]) : row[key] === value)) ?? [];
          return Promise.resolve({ data: rows, error: null }).then(resolve);
        },
      };
      return query;
    },
    rpc: async () => ({ data: null, error: null }),
  };
  return { client: client as unknown as SupabaseClient, scoped };
}

describe("site context loader", () => {
  it("loads org-scoped site, settings, plan limits, active connections, and decrypts only the site's Vault secret", async () => {
    const { client, scoped } = fakeClient();
    const decrypted: string[] = [];
    const context = await loadSiteContext("org_1", "site_1", {
      client,
      decryptSecret: async (id) => { decrypted.push(id); return JSON.stringify({ signingSecret: "secret-value" }); },
    });
    expect(context.businessProfile).toEqual({ business_description: "Local home repairs", services: ["Roof repair"], locations: ["Chennai"], important_pages: ["https://example.test/services"], competitors: ["rival.test"], tracked_questions: ["Who repairs roofs?"] });
    expect(context.settings).toMatchObject({ autonomy: "auto_low", protectedPaths: ["/account"], topicsToAvoid: ["medical"], brandVoiceNotes: "Friendly", weeklyChangeCap: 7, dryRun: false });
    expect(context.plan).toEqual({ id: "pro", limits: { pages_fetched: 2000, changes_per_week: 120, data_spend_micro: 8000 } });
    expect(context.siteConnection?.connector_type).toBe("wordpress");
    expect(context.gscConnection?.connector_type).toBe("gsc");
    expect(context.siteConnectionSecret).toEqual({ signingSecret: "secret-value" });
    expect(decrypted).toEqual(["vault_secret"]);
    expect(scoped.filter((query) => query.table !== "plans").every((query) => query.filters.some(([key, value]) => key === "org_id" && value === "org_1"))).toBe(true);
  });

  it("rejects missing tenant scope before querying", async () => {
    const { client, scoped } = fakeClient();
    await expect(loadSiteContext(" ", "site_1", { client })).rejects.toThrow("org_id is required");
    expect(scoped).toEqual([]);
  });
});
