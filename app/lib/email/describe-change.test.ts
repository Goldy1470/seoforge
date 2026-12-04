import { describe, expect, it } from "vitest";
import { describeChange, describeField, describeStatus } from "./describe-change";

describe("describeChange", () => {
  it("uses plain words and the page path", () => {
    expect(describeChange("meta_description", "https://example.com/wedding-cakes")).toBe("Search result description on /wedding-cakes");
    expect(describeChange("title", "https://example.com/")).toBe("Page title on your homepage");
  });

  it("falls back gracefully for unknown fields and bad URLs", () => {
    expect(describeField("faq_block")).toBe("Faq block");
    expect(describeChange("title", "not a url")).toBe("Page title on not a url");
  });

  it("describes statuses for owners", () => {
    expect(describeStatus("applied")).toBe("done");
    expect(describeStatus("reverted")).toBe("undone");
  });
});
