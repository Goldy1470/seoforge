import { describe, expect, it } from "vitest";
import { assign, EXPERIMENTS, isVariant } from "./index";

describe("experiments", () => {
  it("gives the same visitor the same variant every time", () => {
    const exp = EXPERIMENTS.audit_paywall;
    expect(assign(exp, "visitor-1")).toBe(assign(exp, "visitor-1"));
  });

  it("splits visitors roughly by weight", () => {
    const counts: Record<string, number> = {};
    for (let i = 0; i < 4000; i++) {
      const v = assign(EXPERIMENTS.audit_paywall, `v-${i}`);
      counts[v] = (counts[v] ?? 0) + 1;
    }
    expect(Object.keys(counts).sort()).toEqual(["gate", "open"]);
    expect(counts.open! / 4000).toBeGreaterThan(0.45);
    expect(counts.open! / 4000).toBeLessThan(0.55);
  });

  it("never assigns a zero-weight variant", () => {
    const exp = { key: "t", variants: { a: 0, b: 1 } };
    for (let i = 0; i < 200; i++) expect(assign(exp, `v-${i}`)).toBe("b");
  });

  it("validates variant names", () => {
    expect(isVariant("audit_paywall", "gate")).toBe(true);
    expect(isVariant("audit_paywall", "nope")).toBe(false);
    expect(isVariant("unknown", "gate")).toBe(false);
  });
});
