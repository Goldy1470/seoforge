import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createRepositories, type TenantTable } from "./index";
import { createChangeLog } from "./changes";
import { createSupabaseAgentRunStore } from "../../agent/store";

type Row = Record<string, unknown>;
type Result = { data: unknown; error: { message: string; code?: string } | null };

function fakeSupabase() {
  const tables = new Map<string, Row[]>();
  let seq = 0;
  const client = {
    from(table: string) {
      let operation = "select";
      let body: Row | null = null;
      const filters: Array<[string, unknown]> = [];
      const query = {
        select() { if (operation === "select") operation = "select"; return query; },
        insert(value: Row) { operation = "insert"; body = value; return query; },
        update(value: Row) { operation = "update"; body = value; return query; },
        delete() { operation = "delete"; return query; },
        eq(key: string, value: unknown) { filters.push([key, value]); return query; },
        limit() { return query; },
        single() { return Promise.resolve(execute(true)); },
        maybeSingle() { return Promise.resolve(execute(true, true)); },
        then(resolve: (result: Result) => unknown, reject?: (reason: unknown) => unknown) {
          return Promise.resolve(execute(false)).then(resolve, reject);
        },
      };
      function execute(single: boolean, maybe = false): Result {
        const rows = tables.get(table) ?? [];
        const matched = rows.filter((row) => filters.every(([key, value]) => row[key] === value));
        if (operation === "insert") {
          const input = body ?? {};
          if (table === "site_changes" && rows.some((row) => row.org_id === input.org_id && row.idempotency_key === input.idempotency_key)) {
            return { data: null, error: { code: "23505", message: "duplicate key" } };
          }
          const next = { id: `row_${++seq}`, created_at: "2026-11-18T00:00:00.000Z", ...input };
          rows.push(next);
          tables.set(table, rows);
          return { data: single ? next : [next], error: null };
        }
        if (operation === "update") {
          for (const row of matched) Object.assign(row, body);
          return { data: single ? (matched[0] ?? null) : matched, error: null };
        }
        if (operation === "delete") {
          tables.set(table, rows.filter((row) => !matched.includes(row)));
          return { data: null, error: null };
        }
        if (single) return { data: matched[0] ?? null, error: maybe ? null : matched.length ? null : { message: "not found" } };
        return { data: matched, error: null };
      }
      return query;
    },
  };
  return { client: client as unknown as SupabaseClient, tables };
}

describe("scoped tenant repositories", () => {
  const tables: TenantTable[] = ["agent_runs", "site_changes", "approvals", "opportunities", "reports", "outcomes", "llm_usage", "provider_costs", "alerts"];
  const repoKey = {
    agent_runs: "runs", site_changes: "changes", approvals: "approvals", opportunities: "opportunities",
    reports: "reports", outcomes: "outcomes", llm_usage: "llmUsage", provider_costs: "providerCosts", alerts: "alerts",
  } as const;

  it.each(tables)("scopes %s reads and writes by org_id", async (table) => {
    const { client, tables: rows } = fakeSupabase();
    rows.set(table, [{ id: "r1", org_id: "org_b", site_id: "s1" }]);
    const repo = createRepositories(client)[repoKey[table]];
    expect(await repo.list("org_a")).toEqual([]);
    expect(await repo.get("org_a", "r1")).toBeNull();
    await expect(repo.list(" ")).rejects.toThrow("org_id is required");
    await expect(repo.get("", "r1")).rejects.toThrow("org_id is required");
  });

  it("rejects duplicate change idempotency keys and tracks status", async () => {
    const { client } = fakeSupabase();
    const changes = createChangeLog(client);
    const input = {
      orgId: "org_a", siteId: "site_a", runId: "run_a", opportunityId: "opp_a", riskTier: "AUTO" as const,
      target: { platform: "wordpress", kind: "page", id: "home", url: "https://example.test/" },
      field: "title", before: "Old", after: "New", reason: "Missing title quality signals",
    };
    const row = await changes.record(input);
    expect(row.status).toBe("pending");
    expect(row.idempotency_key).toBe("run_a:opp_a:title");
    await expect(changes.record(input)).rejects.toThrow("duplicate change idempotency key");
    expect((await changes.markApplied("org_a", row.id)).status).toBe("applied");
    expect((await changes.markPreview("org_a", "row_1")).status).toBe("preview");
    expect((await changes.get("org_a", "row_1"))?.status).toBe("preview");
    await expect(changes.markDraft("", row.id)).rejects.toThrow("org_id is required");
  });

  it("persists run step, usage, limits, and payload across store instances", async () => {
    const { client } = fakeSupabase();
    const limits = { maxChanges: 8, maxPagesFetched: 50, maxLlmTokens: 1200, maxDataSpendMicro: 500 };
    const firstStore = createSupabaseAgentRunStore(client);
    const run = await firstStore.create("org_a", "site_a", limits);
    const advanced = await firstStore.setStep("org_a", run.runId, "plan", { observation: { pages: 2 } }, { changes: 1, pagesFetched: 2, llmTokens: 20, dataSpendMicro: 4 });
    const reloaded = await createSupabaseAgentRunStore(client).get("org_a", run.runId);
    expect(reloaded).toEqual(advanced);
    expect(await firstStore.get("org_b", run.runId)).toBeNull();
  });
});
