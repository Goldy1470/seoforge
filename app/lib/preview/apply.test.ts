import { describe, expect, it } from "vitest";
import { canApplyPreview } from "./apply";

const candidate = { status: "preview", riskTier: "AUTO", siteActive: true, paused: false, protectedPage: false, currentValue: "Old", beforeValue: "Old" };
describe("preview apply checks", () => {
  it("allows only an unchanged AUTO preview on an active, unpaused, unprotected site", () => {
    expect(canApplyPreview(candidate).allowed).toBe(true);
    expect(canApplyPreview({ ...candidate, status: "applied" }).allowed).toBe(false);
    expect(canApplyPreview({ ...candidate, riskTier: "APPROVAL" }).allowed).toBe(false);
    expect(canApplyPreview({ ...candidate, currentValue: "Updated" }).reason).toContain("changed");
    expect(canApplyPreview({ ...candidate, siteActive: false }).allowed).toBe(false);
    expect(canApplyPreview({ ...candidate, paused: true }).allowed).toBe(false);
    expect(canApplyPreview({ ...candidate, protectedPage: true }).allowed).toBe(false);
  });
});
