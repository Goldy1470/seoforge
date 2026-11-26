import { describe, it, expect } from "vitest";
import { runWeeklyCycle } from "./cycle";
import { createMemoryAgentRunStore } from "./store";
import { createFakePlanner } from "./llm";
import { createFakeSiteConnector } from "../tools/site/fake";
import { createFakeGsc } from "../tools/google/fake";
import { createFakeDataProvider } from "../tools/data/fake";
import type { SiteContext } from "./context";
import type { SafeFetcher } from "./observe";
import type { SiteChangeRow } from "../db/types";
import type { ChangeLogPort } from "./act";

function testContext(): SiteContext {
  const gscConnection = { id: "gsc_1", org_id: "org_1", site_id: "site_1", connector_type: "gsc", vault_secret_id: null, status: "active", created_at: "2026-01-01T00:00:00Z" };
  return {
    orgId: "org_1", siteId: "site_1",
    site: { id: "site_1", org_id: "org_1", url: "https://example.com/", platform: "wordpress", status: "active", settings: {}, created_at: "2026-01-01T00:00:00Z" },
    businessProfile: { business_description: "", services: [], locations: [], important_pages: [], competitors: [], tracked_questions: [] },
    settings: { autonomy: "approve_all", protectedPaths: [], topicsToAvoid: [], brandVoiceNotes: "", weeklyChangeCap: 10, dryRun: true, killSwitch: false },
    plan: { id: "starter", limits: { pages_fetched: 200, data_spend_micro: 1000 } },
    connections: [gscConnection], siteConnection: null, siteConnectionSecret: null, gscConnection,
  };
}

const offlineFetcher: SafeFetcher = async (rawUrl) => {
  const url = new URL(rawUrl);
  const text = url.pathname === "/robots.txt" ? "User-agent: *\\nAllow: /" : url.pathname.endsWith(".xml") ? "<urlset></urlset>" : "<html><head><title>Example test page title is long enough</title><meta name=\"description\" content=\"A sufficiently detailed description gives a useful reason for visitors to click this result.\"></head><body><h1>Example</h1><p>Useful test content for safe offline observation.</p></body></html>";
  return { url: rawUrl, status: 200, text, bodyBytes: text.length, headers: { "content-type": url.pathname.endsWith(".txt") ? "text/plain" : url.pathname.endsWith(".xml") ? "application/xml" : "text/html" } };
};

describe("weekly agent cycle e2e", () => {
  it("runs observe→plan→act→verify→report with fakes", async () => {
    const res = await runWeeklyCycle(
      { orgId: "org_1", siteId: "site_1", dryRun: false, killSwitch: false },
      {
        store: createMemoryAgentRunStore(),
        planner: createFakePlanner(),
        site: createFakeSiteConnector(),
        gsc: createFakeGsc(),
        data: createFakeDataProvider(),
        siteContext: testContext(),
        fetcher: offlineFetcher,
        guardrails: {
          orgId: "org_1",
          siteId: "site_1",
          dryRun: false,
          killSwitch: false,
          protectedPaths: [],
          maxChangesPerRun: 10,
          autonomy: "auto_all_auto",
        },
      },
    );
    expect(res.report).toContain("Weekly Rankra report");
    expect(res.aborted).toBeUndefined();
  });

  it("aborts on kill switch", async () => {
    const res = await runWeeklyCycle(
      { orgId: "org_1", siteId: "site_1", dryRun: true, killSwitch: true },
      {
        store: createMemoryAgentRunStore(),
        planner: createFakePlanner(),
        site: createFakeSiteConnector(),
        gsc: createFakeGsc(),
        guardrails: {
          orgId: "org_1",
          siteId: "site_1",
          dryRun: true,
          killSwitch: true,
          protectedPaths: [],
          maxChangesPerRun: 5,
          autonomy: "approve_all",
        },
      },
    );
    expect(res.aborted).toBe("kill_switch");
  });

  it("aborts when billing gate blocks agent work", async () => {
    const res = await runWeeklyCycle(
      { orgId: "org_1", siteId: "site_1", dryRun: false, killSwitch: false },
      {
        store: createMemoryAgentRunStore(),
        planner: createFakePlanner(),
        site: createFakeSiteConnector(),
        gsc: createFakeGsc(),
        guardrails: {
          orgId: "org_1",
          siteId: "site_1",
          dryRun: false,
          killSwitch: false,
          protectedPaths: [],
          maxChangesPerRun: 10,
          autonomy: "auto_all_auto",
        },
        billingGate: () => ({ allowed: false, reason: "No active subscription", mode: "report" }),
      },
    );
    expect(res.aborted).toBe("billing");
  });

  it("resumes at act after a failure without applying the same change twice", async () => {
    const memory = createMemoryAgentRunStore();
    let failVerify = true;
    const store = {
      ...memory,
      async setStep(orgId: string, runId: string, step: import("./types").AgentStep, patch?: Record<string, unknown>, usage?: import("./types").RunUsage) {
        if (step === "verify" && failVerify) { failVerify = false; throw new Error("simulated checkpoint failure"); }
        return memory.setStep(orgId, runId, step, patch, usage);
      },
    };
    const changes = new Map<string, SiteChangeRow>();
    const log: ChangeLogPort = {
      async record(input) {
        const key = `${input.runId}:${input.opportunityId}:${input.field}`;
        const found = [...changes.values()].find((row) => row.idempotency_key === key);
        if (found) return found;
        const row = { id: "change-1", org_id: input.orgId, site_id: input.siteId, run_id: input.runId, risk_tier: input.riskTier, status: "pending", target_platform: input.target.platform, target_kind: input.target.kind, target_id: input.target.id, target_url: input.target.url, field: input.field, before_value: input.before, after_value: input.after, reason: input.reason, idempotency_key: key, before_snapshot: null, after_snapshot: null, platform_change_id: null, created_at: new Date().toISOString() } as SiteChangeRow;
        changes.set(row.id, row); return row;
      },
      async markApplied(_org, id, platformId) { const row = { ...changes.get(id)!, status: "applied" as const, platform_change_id: platformId ?? null }; changes.set(id, row); return row; },
      async markDraft(_org, id) { const row = { ...changes.get(id)!, status: "draft" as const }; changes.set(id, row); return row; },
      async markPreview(_org, id) { const row = { ...changes.get(id)!, status: "preview" as const }; changes.set(id, row); return row; },
      async markFailed(_org, id) { const row = { ...changes.get(id)!, status: "failed" as const }; changes.set(id, row); return row; },
      async markReverted(_org, id) { const row = { ...changes.get(id)!, status: "reverted" as const }; changes.set(id, row); return row; },
      async get(_org, id) { return changes.get(id) ?? null; },
    };
    const site = createFakeSiteConnector();
    let writes = 0;
    const setFields = site.setSeoFields;
    site.setSeoFields = async (...args) => { writes += 1; return setFields(...args); };
    let plannerCalls = 0;
    const planner = { async plan(observation: import("./observe").Observation) {
      plannerCalls += 1;
      return { plan: { opportunities: [{ id: "stable-title", title: "Title", reason: "Improve title", tier: "AUTO" as const, action: "set_seo" as const, field: "title", target: { pageId: "home", kind: "page" as const, url: observation.pages[0]!.url, field: "title" }, proposedValue: "Better example title" }] }, tokensUsed: 0, mode: "fake" as const };
    } };
    const payload = { orgId: "org_1", siteId: "site_1", dryRun: false, killSwitch: false, idempotencyKey: "site_1:2026-W10" };
    const deps = {
      store, planner, site, siteContext: testContext(), fetcher: offlineFetcher, actDeps: { changeLog: log },
      guardrails: { orgId: "org_1", siteId: "site_1", dryRun: false, killSwitch: false, protectedPaths: [], maxChangesPerRun: 10, autonomy: "auto_all_auto" as const },
    };
    await expect(runWeeklyCycle(payload, deps)).rejects.toThrow("simulated checkpoint failure");
    const resumed = await runWeeklyCycle(payload, deps);
    expect(resumed.report).toContain("Weekly Rankra report");
    expect(writes).toBe(1);
    expect(plannerCalls).toBe(1);
  });

  it("rechecks the kill switch between persisted steps", async () => {
    let checks = 0;
    const planner = createFakePlanner();
    const res = await runWeeklyCycle(
      { orgId: "org_1", siteId: "site_1", dryRun: true, killSwitch: false, idempotencyKey: "kill-test" },
      { store: createMemoryAgentRunStore(), planner, site: createFakeSiteConnector(), siteContext: testContext(), fetcher: offlineFetcher, guardrails: { orgId: "org_1", siteId: "site_1", dryRun: true, killSwitch: false, protectedPaths: [], maxChangesPerRun: 5, autonomy: "approve_all" }, checkKillSwitch: async () => ++checks > 1 },
    );
    expect(res.aborted).toBe("kill_switch");
  });

  it("keeps a past-due run report-only and explains paused writes", async () => {
    const site = createFakeSiteConnector();
    let writes = 0;
    const setFields = site.setSeoFields;
    site.setSeoFields = async (...args) => { writes += 1; return setFields(...args); };
    const planner = {
      async plan() {
        return { plan: { opportunities: [{ id: "title-1", title: "Improve title", reason: "The title can be clearer.", tier: "AUTO" as const, action: "set_seo" as const, field: "title" as const, target: { pageId: "home", kind: "page" as const, url: "https://example.com/", field: "title" as const }, proposedValue: "A clearer example title" }] }, tokensUsed: 0, mode: "fake" as const };
      },
    };
    const result = await runWeeklyCycle(
      { orgId: "org_1", siteId: "site_1", dryRun: false, killSwitch: false },
      {
        store: createMemoryAgentRunStore(), planner, site, siteContext: testContext(), fetcher: offlineFetcher,
        guardrails: { orgId: "org_1", siteId: "site_1", dryRun: false, killSwitch: false, protectedPaths: [], maxChangesPerRun: 10, autonomy: "auto_all_auto" },
        billingGate: () => ({ allowed: true, allowWrites: false, mode: "report", reason: "Payment is past due. Reports continue, but site writes are paused." }),
      },
    );
    expect(result.aborted).toBeUndefined();
    expect(result.report).toContain("Payment is past due");
    expect(writes).toBe(0);
  });
});
