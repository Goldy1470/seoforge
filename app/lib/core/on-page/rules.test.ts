import { describe, expect, it } from "vitest";
import { anchorFindings, ruleFirst, ruleHeadings, ruleImages, ruleMeta, ruleTitle } from "./rules";
const Q = "best crm for d2c";
describe("on-page rules", () => {
  it("rule1", () => {
    expect(ruleTitle("Highprime", "")[0].level).toBe("warn");
    expect(ruleTitle("Best CRM Software For D2c Brands 2026 | Highprime", Q)[0].level).toBe("ok");
  });
  it("rule2", () => {
    expect(ruleMeta("best crm for d2c", "Best CRM For D2c")[0].level).toBe("warn");
    expect(ruleMeta("Best CRM for D2C - pricing tables for 3 plans, free demo in 48h, trusted by 40+ brands.", "Best CRM For D2c | Highprime")[0].level).toBe("ok");
  });
  it("rule3-6", () => {
    expect(ruleHeadings(["Features", "How it works?"]).some(x => x.detail.includes("question form"))).toBe(true);
    expect(ruleFirst("Best CRM for D2C brands works by syncing Shopify.", "", Q)[0].level).toBe("ok");
    expect(ruleImages(4)[0].level).toBe("warn");
    expect(anchorFindings("click here", "Free Guides for D2C Brands")[0].detail).toContain("generic anchor");
  });
});
