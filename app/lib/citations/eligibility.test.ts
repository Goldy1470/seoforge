import { describe, expect, it } from "vitest";
import { citationChecksAllowed } from "./eligibility";

const base = { subscriptionStatus: "active", skipRequested: false, hasAnswerModel: true, hasOverviewData: false };

describe("citationChecksAllowed", () => {
  it("runs for active and trialing accounts with a source", () => {
    expect(citationChecksAllowed(base).allowed).toBe(true);
    expect(citationChecksAllowed({ ...base, subscriptionStatus: "trialing" }).allowed).toBe(true);
  });

  it("spends nothing for past-due or cancelled accounts", () => {
    expect(citationChecksAllowed({ ...base, subscriptionStatus: "past_due" })).toEqual({ allowed: false, reason: "subscription_not_active" });
    expect(citationChecksAllowed({ ...base, subscriptionStatus: "cancelled" }).allowed).toBe(false);
  });

  it("runs with AI Overview data alone when no answer model is set up", () => {
    expect(citationChecksAllowed({ ...base, hasAnswerModel: false, hasOverviewData: true }).allowed).toBe(true);
  });

  it("needs at least one source, and honours an explicit skip", () => {
    expect(citationChecksAllowed({ ...base, hasAnswerModel: false }).reason).toBe("no_source_configured");
    expect(citationChecksAllowed({ ...base, skipRequested: true }).reason).toBe("skipped_by_request");
  });
});
