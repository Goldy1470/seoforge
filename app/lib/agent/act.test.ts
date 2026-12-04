import { describe, expect, it } from "vitest";
import { actOnPlan, revertChange, type ChangeLogPort } from "./act";
import type { PlanOpportunity } from "./plan-schema";
import type { SiteChangeRow } from "../db/types";
import { createFakeSiteConnector } from "../tools/site/fake";
import type { GuardrailContext, SiteConnector } from "../tools/site/types";
import type { SafeFetcher } from "./observe";

const baseGuardrails: GuardrailContext = {
  orgId: "org-a", siteId: "site-a", dryRun: false, killSwitch: false, protectedPaths: [],
  maxChangesPerRun: 5, changesApplied: 0, autonomy: "auto_all_auto", billingAllowsWrites: true,
};

const opp = (id = "opp-1", tier: "AUTO" | "APPROVAL" = "AUTO"): PlanOpportunity => ({
  id, title: "Improve the page title", reason: "The title is missing an important phrase.", tier, action: "set_seo",
  field: "title", target: { pageId: "page-1", kind: "page", url: "https://example.com/page", field: "title" },
  currentValue: "Current page title", proposedValue: "A clearer title for local business services",
});

const goodFetch: SafeFetcher = async (url) => ({
  url, status: 200, text: "<html><head><title>Page</title></head><body><h1>Page</h1></body></html>", bodyBytes: 80, headers: { "content-type": "text/html" },
});

function changeRow(status: SiteChangeRow["status"] = "pending"): SiteChangeRow {
  return {
    id: "change-1", org_id: "org-a", site_id: "site-a", created_at: "2026-11-18T00:00:00Z", run_id: "run-1",
    risk_tier: "AUTO", status, target_platform: "wordpress", target_kind: "page", target_id: "page-1", target_url: "https://example.com/page",
    field: "title", before_value: "Original title", after_value: "Updated title", reason: "Test", idempotency_key: "key",
    before_snapshot: null, after_snapshot: null, platform_change_id: "platform-1",
  };
}

function logger(events: string[] = []) {
  let row = changeRow();
  const changes: ChangeLogPort = {
    async record() { events.push("record"); row = changeRow("pending"); return row; },
    async markApplied(_org, _id, platformId) { events.push("markApplied"); row = { ...row, status: "applied", platform_change_id: platformId ?? null }; return row; },
    async markDraft(_org, _id, platformId) { events.push("markDraft"); row = { ...row, status: "draft", platform_change_id: platformId ?? null }; return row; },
    async markPreview() { events.push("markPreview"); row = { ...row, status: "preview" }; return row; },
    async markFailed() { events.push("markFailed"); row = { ...row, status: "failed" }; return row; },
    async markReverted() { events.push("markReverted"); row = { ...row, status: "reverted" }; return row; },
    async get() { events.push("getChange"); return row; },
  };
  return { changes, get row() { return row; } };
}

function fakeSite(events: string[] = []): SiteConnector {
  const site = createFakeSiteConnector();
  const originalGet = site.getSeoFields;
  const originalSet = site.setSeoFields;
  site.detect = async () => "wordpress";
  site.getSeoFields = async (ref) => { events.push("getFields"); return (await originalGet(ref)); };
  site.setSeoFields = async (ref, fields, tier) => { events.push("write"); return originalSet(ref, fields, tier); };
  site.revert = async (id) => { events.push(`revert:${id}`); return { changeId: id, status: "applied" }; };
  site.stageApproval = async (ref, field, value) => { void ref; void field; void value; events.push("stageApproval"); return { changeId: "draft-1", status: "draft" }; };
  return site;
}

describe("act step guardrails and change log", () => {
  it("writes the pending log before changing the platform", async () => {
    const events: string[] = [];
    const site = fakeSite(events);
    const { changes } = logger(events);
    const result = await actOnPlan(site, baseGuardrails, [opp()], { changes: 0, pagesFetched: 0, llmTokens: 0, dataSpendMicro: 0 }, { runId: "run-1", changeLog: changes, fetcher: async (url) => { events.push("fetch"); return goodFetch(url); } });
    expect(events.indexOf("record")).toBeLessThan(events.indexOf("write"));
    expect(result.applied).toBe(1);
  });

  it("records previews during dry-run without touching the connector", async () => {
    const events: string[] = [];
    const { changes } = logger(events);
    const result = await actOnPlan(fakeSite(events), { ...baseGuardrails, dryRun: true }, [opp()], { changes: 0, pagesFetched: 0, llmTokens: 0, dataSpendMicro: 0 }, { runId: "run-1", changeLog: changes });
    expect(events).toContain("record");
    expect(events).toContain("markPreview");
    expect(events).not.toContain("write");
    expect(result.previews).toBe(1);
  });

  it("blocks protected paths before recording or writing", async () => {
    const events: string[] = [];
    const { changes } = logger(events);
    const result = await actOnPlan(fakeSite(events), { ...baseGuardrails, protectedPaths: ["/page"] }, [opp()], { changes: 0, pagesFetched: 0, llmTokens: 0, dataSpendMicro: 0 }, { runId: "run-1", changeLog: changes });
    expect(result.skipped).toBe(1);
    expect(events).not.toContain("record");
    expect(events).not.toContain("write");
  });

  it("checks the kill switch between plan items", async () => {
    const events: string[] = [];
    let checks = 0;
    const { changes } = logger(events);
    const result = await actOnPlan(fakeSite(events), baseGuardrails, [opp("one"), opp("two")], { changes: 0, pagesFetched: 0, llmTokens: 0, dataSpendMicro: 0 }, {
      runId: "run-1", changeLog: changes, fetcher: goodFetch, isKillSwitchActive: () => ++checks > 1,
    });
    expect(result.applied).toBe(1);
    expect(result.skipped).toBe(1);
  });

  it("stages an approval draft and persists the approval row", async () => {
    const events: string[] = [];
    const { changes } = logger(events);
    let approvalCount = 0;
    const result = await actOnPlan(fakeSite(events), baseGuardrails, [opp("approval", "APPROVAL")], { changes: 0, pagesFetched: 0, llmTokens: 0, dataSpendMicro: 0 }, {
      runId: "run-1", changeLog: changes, approvals: { async insert() { approvalCount += 1; } },
    });
    expect(events).toContain("stageApproval");
    expect(approvalCount).toBe(1);
    expect(result.drafts).toBe(1);
    expect(events).not.toContain("write");
  });

  it("writes alt text through the connector and logs it", async () => {
    const events: string[] = [];
    const { changes } = logger(events);
    const site = fakeSite(events);
    site.setAltText = async (ref, imageId, alt) => { void ref; expect(imageId).toBe("42"); expect(alt).toBe("A useful image description"); events.push("altWrite"); return { changeId: "alt-change", status: "applied" }; };
    const result = await actOnPlan(site, baseGuardrails, [{ ...opp("alt"), action: "set_alt", field: "altText", target: { pageId: "42", kind: "page", url: "https://example.com/page", field: "altText" }, proposedValue: "A useful image description" }], { changes: 0, pagesFetched: 0, llmTokens: 0, dataSpendMicro: 0 }, { runId: "run-1", changeLog: changes, fetcher: goodFetch });
    expect(events.indexOf("record")).toBeLessThan(events.indexOf("altWrite"));
    expect(result.applied).toBe(1);
  });

  it("creates new-page proposals as drafts and keeps dry-run from writing them", async () => {
    const events: string[] = [];
    const { changes } = logger(events);
    const site = fakeSite(events);
    site.createDraft = async (ref, body) => { expect(ref.title).toBe("New guide"); expect(body).toContain("Draft body"); events.push("createDraft"); return { changeId: "draft-platform-1", status: "draft" }; };
    const draftOpportunity: PlanOpportunity = { ...opp("new-page", "APPROVAL"), title: "New guide", action: "create_draft", field: "content", proposedValue: "<p>Draft body</p>" };
    const result = await actOnPlan(site, baseGuardrails, [draftOpportunity], { changes: 0, pagesFetched: 0, llmTokens: 0, dataSpendMicro: 0 }, { runId: "run-1", changeLog: changes });
    expect(result.drafts).toBe(1);
    expect(events).toContain("createDraft");

    events.length = 0;
    const preview = await actOnPlan(site, { ...baseGuardrails, dryRun: true }, [draftOpportunity], { changes: 0, pagesFetched: 0, llmTokens: 0, dataSpendMicro: 0 }, { runId: "run-2", changeLog: changes });
    expect(preview.previews).toBe(1);
    expect(events).not.toContain("createDraft");
  });

  it("reverts an applied change and records an audit event; repeated undo is a no-op", async () => {
    const events: string[] = [];
    const { changes } = logger(events);
    await changes.markApplied("org-a", "change-1", "platform-1");
    let audits = 0;
    const site = fakeSite(events);
    const first = await revertChange(site, changes, { async record() { audits += 1; } }, "change-1", "org-a");
    const second = await revertChange(site, changes, { async record() { audits += 1; } }, "change-1", "org-a");
    expect(first.reverted).toBe(true);
    expect(second.reverted).toBe(false);
    expect(events).toContain("revert:platform-1");
    expect(audits).toBe(1);
  });

  it("automatically undoes a write when the page returns HTTP 500", async () => {
    const events: string[] = [];
    const { changes } = logger(events);
    let fetchCount = 0;
    let alertCount = 0;
    const fetcher: SafeFetcher = async (url) => {
      fetchCount += 1;
      return { ...goodFetch(url), status: fetchCount === 1 ? 200 : 500 };
    };
    const result = await actOnPlan(fakeSite(events), baseGuardrails, [opp()], { changes: 0, pagesFetched: 0, llmTokens: 0, dataSpendMicro: 0 }, {
      runId: "run-1", changeLog: changes, fetcher, alerts: { async insert() { alertCount += 1; } },
    });
    expect(result.reverted).toBe(1);
    expect(events).toContain("revert:chg_1");
    expect(alertCount).toBe(1);
  });
});
