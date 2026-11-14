import { describe, it, expect } from "vitest";
import { checkSubscriptionActive, checkUsageAgainstPlan } from "./check";
import { zeroUsage } from "./fake";

describe("billing checks", () => {
  it("requires active subscription for agent work", () => {
    expect(checkSubscriptionActive("active").allowed).toBe(true);
    expect(checkSubscriptionActive("canceled").allowed).toBe(false);
  });
  it("enforces starter site limit", () => {
    const u = { ...zeroUsage(), sites: 2 };
    expect(checkUsageAgainstPlan("starter", u).allowed).toBe(false);
  });
});
