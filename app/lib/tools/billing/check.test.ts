import { describe, it, expect } from "vitest";
import { canInviteWithinSeatLimit } from "@/lib/billing/seats";
import { checkSubscriptionActive, checkUsageAgainstPlan } from "./check";
import { zeroUsage } from "./fake";

describe("billing checks", () => {
  it("requires active subscription for agent work", () => {
    expect(checkSubscriptionActive("active").allowed).toBe(true);
    expect(checkSubscriptionActive("canceled").allowed).toBe(false);
  });
  it("allows trial and past-due reports while blocking writes", () => {
    expect(checkSubscriptionActive("trialing")).toMatchObject({ allowed: true, allowWrites: false });
    expect(checkSubscriptionActive("past_due")).toMatchObject({ allowed: true, allowWrites: false, mode: "report" });
    expect(checkSubscriptionActive("active")).toMatchObject({ allowed: true, allowWrites: true });
  });
  it("enforces site, weekly, page, draft, AI-check, and seat caps", () => {
    const cases = [
      { field: "sites" as const, value: 2, label: "Site" },
      { field: "changesThisWeek" as const, value: 11, label: "Weekly change" },
      { field: "pagesFetched" as const, value: 201, label: "Pages fetched" },
      { field: "newDraftsThisMonth" as const, value: 5, label: "New drafts" },
      { field: "aiCitationChecksThisMonth" as const, value: 21, label: "AI citation check" },
      { field: "seats" as const, value: 3, label: "Seat" },
    ];
    for (const testCase of cases) {
      const result = checkUsageAgainstPlan("starter", { ...zeroUsage(), [testCase.field]: testCase.value });
      expect(result.allowed, `${testCase.label} should be blocked`).toBe(false);
      expect(result.reason).toContain(testCase.label);
    }
    expect(canInviteWithinSeatLimit(1, 0, 2)).toBe(true);
    expect(canInviteWithinSeatLimit(1, 1, 2)).toBe(false);
  });
});
