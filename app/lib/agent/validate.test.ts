import { describe, expect, it } from "vitest";
import type { OpportunityCandidate } from "./opportunities";
import { validateProposal } from "./validate";

const candidate = (type: OpportunityCandidate["type"], currentValue: string | null = "Existing safe value"): OpportunityCandidate => ({
  id: "opp_1", type, target: { pageId: "p1", kind: "page", url: "https://example.com", field: type }, currentValue,
  evidence: { check: "check", detail: "detail", source: "on_page", metrics: { current: null, previous: null }, inputs: { impressions: null, position: null, clicks: null, pageImportance: 1 } },
  riskTier: "AUTO", effort: 1, impact: 5, score: 5, title: "Fix page", reason: "Observed issue", firstSeenAt: "2026-01-01", lastSeenAt: "2026-01-01",
});

describe("planner proposal validation", () => {
  it.each([
    ["title", "A clear new page title with useful terms", "The page helps local businesses"],
    ["meta_description", "A useful description that explains the service clearly and gives visitors a reason to learn more today", "This company helps local businesses improve search visibility for new customers."],
    ["alt_text", "A person checking a printed report beside a laptop", "A photo shows a person reviewing a report."],
  ] as const)("accepts valid %s text", (type, proposal, source) => {
    expect(validateProposal(candidate(type), proposal, source)).toEqual({ valid: true });
  });

  it("rejects empty, unchanged, over-length, short, and repeated-word values", () => {
    expect(validateProposal(candidate("title"), "   ", "Source text")).toMatchObject({ valid: false });
    expect(validateProposal(candidate("title", "Same value"), "Same value", "Source text")).toMatchObject({ valid: false });
    expect(validateProposal(candidate("title"), "x".repeat(61), "Source text")).toMatchObject({ valid: false });
    expect(validateProposal(candidate("meta_description"), "Too short", "Source text")).toMatchObject({ valid: false });
    expect(validateProposal(candidate("alt_text"), "dog dog dog running", "A dog runs in a park")).toMatchObject({ valid: false });
  });

  it("blocks unsupported price or guarantee claims and mismatched language", () => {
    expect(validateProposal(candidate("title"), "Guaranteed results for $99", "A local business consulting service" )).toMatchObject({ valid: false });
    expect(validateProposal(candidate("title"), "Le service et les clients locaux", "The service and the company help customers every day")).toMatchObject({ valid: false });
  });
});
