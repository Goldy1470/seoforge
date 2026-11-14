import { describe, it, expect } from "vitest";
import { resolveTier, isProtectedPath } from "./guardrails";

const base = {
  orgId: "o",
  siteId: "s",
  dryRun: false,
  killSwitch: false,
  protectedPaths: ["/pricing"],
  maxChangesPerRun: 5,
  changesApplied: 0,
  autonomy: "auto_low" as const,
};

describe("guardrails", () => {
  it("blocks on kill switch", () => {
    expect(resolveTier("AUTO", { ...base, killSwitch: true }).allowed).toBe(false);
  });
  it("downgrades AUTO to approval when approve_all", () => {
    const d = resolveTier("AUTO", { ...base, autonomy: "approve_all" });
    expect(d.effectiveTier).toBe("APPROVAL");
  });
  it("dry run allows without applying semantics", () => {
    expect(resolveTier("AUTO", { ...base, dryRun: true }).allowed).toBe(true);
  });
  it("protected paths", () => {
    expect(isProtectedPath("/pricing", base.protectedPaths)).toBe(true);
    expect(isProtectedPath("/blog", base.protectedPaths)).toBe(false);
  });
});
