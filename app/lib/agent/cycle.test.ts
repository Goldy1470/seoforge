import { describe, it, expect } from "vitest";
import { runWeeklyCycle } from "./cycle";
import { createMemoryAgentRunStore } from "./store";
import { createFakePlanner } from "./llm";
import { createFakeSiteConnector } from "../tools/site/fake";
import { createFakeGsc } from "../tools/google/fake";
import { createFakeDataProvider } from "../tools/data/fake";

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
