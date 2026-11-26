import type { BusinessProfile } from "../business-profile";
import { emptyBusinessProfile } from "../business-profile";

export type HomepageSummary = { title?: string; metaDesc?: string };
export type BusinessProfileFormDraft = { businessDescription: string; services: string[]; locations: string[] };

export function prefillBusinessProfile(homepage: HomepageSummary, saved: Partial<BusinessProfile> = {}): BusinessProfileFormDraft {
  const description = typeof saved.business_description === "string" && saved.business_description.trim()
    ? saved.business_description
    : homepage.metaDesc?.trim() || homepage.title?.trim() || "";
  return {
    businessDescription: description,
    services: Array.isArray(saved.services) ? saved.services : [],
    locations: Array.isArray(saved.locations) ? saved.locations : [],
  };
}

export function emptyOnboardingBusinessProfile(): BusinessProfile {
  return emptyBusinessProfile();
}

export function onboardingBusinessStepNext(input: { skipForNow: boolean; profileValid: boolean }): number {
  return input.skipForNow || input.profileValid ? 5 : 4;
}