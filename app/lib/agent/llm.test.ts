import { describe, expect, it } from "vitest";
import type { OpportunityCandidate } from "./opportunities";
import type { Observation } from "./observe";
import { createAnthropicPlanner, createRulesOnlyPlanner } from "./llm";

const candidate = (type: OpportunityCandidate["type"], id = "opp-1", riskTier: OpportunityCandidate["riskTier"] = "APPROVAL"): OpportunityCandidate => ({
  id, type, target: { pageId: "page-1", kind: "page", url: "https://example.com/service", field: type }, currentValue: "Existing descriptive title for a service",
  evidence: { check: "1-title", detail: "Title needs work", source: "on_page", metrics: { current: null, previous: null }, inputs: { impressions: 100, position: 12, clicks: 4, pageImportance: 1 } },
  riskTier, effort: 1, impact: 8, score: 8, title: "Improve this page title", reason: "Title needs work", firstSeenAt: "2026-11-18", lastSeenAt: "2026-11-18",
});
const observation: Observation = {
  rubricScore: 0, gscRows: null, siteHealthy: true,
  siteSummary: { url: "https://example.com", pagesDiscovered: 1, pagesAudited: 1, rubricScore: 0, gscConnected: false },
  pages: [{ id: "page-1", kind: "page", url: "https://example.com/service", canonicalUrl: "https://example.com/service", title: "Existing descriptive title for a service", metaDescription: null, rubricScore: 0, wordCount: 100, sourceTextSample: "The company provides local business services for customers.", findings: [], metrics: { current: null, previous: null }, primaryQuery: null }],
  queries: [], gsc: { connected: false, siteUrl: null, currentWindow: { startDate: "a", endDate: "b" }, previousWindow: { startDate: "c", endDate: "d" } },
  sourcesUsed: [], sourcesMissing: [], budgetUsed: { fetches: 0, pagesFetched: 1, marketQueries: 0, dataSpendMicro: 0 },
};

describe("AI planner", () => {
  it("validates proposals and assigns tier from the opportunity, never the model output", async () => {
    const planner = createAnthropicPlanner({ apiKey: "test-only", generate: async () => ({
      output: { opportunities: [{ id: "opp-1", reason: "Clarifies the service for searchers.", proposedValue: "Local business services with clear customer support" }] }, inputTokens: 320, outputTokens: 44,
    }) });
    const result = await planner.plan(observation, 5, [candidate("title")], { name: "Example", businessDescription: "Local services", brandVoiceNotes: "Plain", topicsToAvoid: [] }, 1000);
    expect(result.plan.opportunities[0]).toMatchObject({ tier: "APPROVAL", proposedValue: "Local business services with clear customer support", action: "set_seo" });
    expect(result.tokensUsed).toBe(364);
    expect(result.mode).toBe("model");
  });

  it("drops invalid and over-length model output with reasons", async () => {
    const planner = createAnthropicPlanner({ apiKey: "test-only", generate: async () => ({
      output: { opportunities: [
        { id: "opp-1", reason: "Too long for a title.", proposedValue: "x".repeat(61) },
        { id: "missing", reason: "Unknown." },
      ] }, inputTokens: 100, outputTokens: 50,
    }) });
    const result = await planner.plan(observation, 5, [candidate("title")], undefined, 1000);
    expect(result.plan.opportunities).toEqual([]);
    expect(result.dropped).toHaveLength(2);
  });

  it("returns score-ranked report-only candidates when no API key is configured", async () => {
    const planner = createRulesOnlyPlanner();
    const result = await planner.plan(observation, 1, [candidate("title", "higher"), candidate("schema", "lower")]);
    expect(result.mode).toBe("rules_only");
    expect(result.tokensUsed).toBe(0);
    expect(result.plan.opportunities[0]).toMatchObject({ id: "higher" });
    expect(result.plan.opportunities[0]?.proposedValue).toBeUndefined();
  });

  it("stops without a model call when the token cap is exhausted", async () => {
    let called = false;
    const generate = async () => { called = true; throw new Error("must not generate when the token cap is exhausted"); };
    const planner = createAnthropicPlanner({ apiKey: "test-only", generate: generate as never });
    const result = await planner.plan(observation, 5, [candidate("title")], undefined, 0);
    expect(result.mode).toBe("token_cap");
    expect(called).toBe(false);
  });
});
