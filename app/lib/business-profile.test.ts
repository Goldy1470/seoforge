import { describe, expect, it } from "vitest";
import { emptyBusinessProfile, parseBusinessProfile } from "./business-profile";

describe("business profile validation", () => {
  it("normalizes same-site important URLs and competitor domains", () => {
    const result = parseBusinessProfile({
      business_description: "  Local roofer  ",
      services: ["Roof repair", " Roof repair "],
      important_pages: ["https://www.example.com/services/roof/#top"],
      competitors: ["WWW.Rival.test"],
      tracked_questions: ["Who fixes roofs?"],
    }, "https://example.com/");
    expect(result).toMatchObject({
      business_description: "Local roofer",
      services: ["Roof repair"],
      important_pages: ["https://www.example.com/services/roof"],
      competitors: ["rival.test"],
      tracked_questions: ["Who fixes roofs?"],
    });
  });

  it("rejects malformed and foreign-domain important-page URLs", () => {
    expect(() => parseBusinessProfile({ important_pages: ["not a URL"] }, "https://example.com"))
      .toThrow("Important page URLs must belong to this site");
    expect(() => parseBusinessProfile({ important_pages: ["https://elsewhere.test/services"] }, "https://example.com"))
      .toThrow("Important page URLs must belong to this site");
  });

  it("rejects competitor paths and duplicate domains after normalization", () => {
    expect(() => parseBusinessProfile({ competitors: ["rival.test/services"] }, "https://example.com"))
      .toThrow("without a path or query");
    expect(() => parseBusinessProfile({ competitors: ["www.rival.test", "https://rival.test/"] }, "https://example.com"))
      .toThrow("must be unique");
  });

  it("allows owners to skip business details during onboarding", () => {
    expect(emptyBusinessProfile()).toEqual({
      business_description: "", services: [], locations: [], important_pages: [], competitors: [], tracked_questions: [],
    });
  });
});