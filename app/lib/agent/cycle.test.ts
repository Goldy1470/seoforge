import { describe, it, expect } from "vitest";
import { runWeeklyCycle } from "./cycle";
import { createMemoryAgentRunStore } from "./store";
import { createFakePlanner } from "./llm";
import { createFakeSiteConnector } from "../tools/site/fake";
import { createFakeGsc } from "../tools/google/fake";
import { createFakeDataProvider } from "../tools/data/fake";
import type { SiteContext } from "./context";
import type { SafeFetcher } from "./observe";

function testContext(): SiteContext {
  const gscConnection = { id: "gsc_1", org_id: "org_1", site_id: "site_1", connector_type: "gsc", vault_secret_id: null, status: "active", created_at: "2026-01-01T00:00:00Z" };
  return {
    orgId: "org_1", siteId: "site_1",
    site: { id: "site_1", org_id: "org_1", url: "https://example.com/", platform: "wordpress", status: "active", settings: {}, created_at: "2026-01-01T00:00:00Z" },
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

});
