import { describe, expect, it } from "vitest";
import { onboardingBusinessStepNext, prefillBusinessProfile } from "./business-profile";

describe("onboarding business profile step", () => {
  it("prefills the description from homepage metadata and preserves saved details", () => {
    expect(prefillBusinessProfile({ title: "Acme Roofers", metaDesc: "Roof repairs in Chennai." })).toMatchObject({
      businessDescription: "Roof repairs in Chennai.", services: [], locations: [],
    });
    expect(prefillBusinessProfile({ title: "Acme" }, {
      business_description: "Saved summary", services: ["Roof repair"], locations: ["Chennai"],
    })).toEqual({ businessDescription: "Saved summary", services: ["Roof repair"], locations: ["Chennai"] });
  });

  it("lets an owner skip the optional profile and continue to the baseline step", () => {
    expect(onboardingBusinessStepNext({ skipForNow: true, profileValid: false })).toBe(5);
    expect(onboardingBusinessStepNext({ skipForNow: false, profileValid: true })).toBe(5);
    expect(onboardingBusinessStepNext({ skipForNow: false, profileValid: false })).toBe(4);
  });
});