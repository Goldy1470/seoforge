import { z } from "zod";

export const businessProfileInputSchema = z.object({
  business_description: z.string().trim().max(1200).default(""),
  services: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
  locations: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
  important_pages: z.array(z.string().trim().min(1).max(2048)).max(50).default([]),
  competitors: z.array(z.string().trim().min(1).max(253)).max(30).default([]),
  tracked_questions: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
});
export type BusinessProfile = z.infer<typeof businessProfileInputSchema>;

function normalizedHost(host: string): string {
  return host.toLowerCase().replace(/^www\./, "");
}

function normalizeImportantPage(value: string, siteUrl: string): string | null {
  try {
    const page = new URL(value);
    const site = new URL(siteUrl);
    if (!["http:", "https:"].includes(page.protocol) || page.username || page.password) return null;
    if (normalizedHost(page.hostname) !== normalizedHost(site.hostname)) return null;
    page.hash = "";
    page.search = "";
    if (page.pathname.length > 1) page.pathname = page.pathname.replace(/\/+$/, "");
    return page.toString();
  } catch {
    return null;
  }
}

function normalizeCompetitor(value: string): string | null {
  try {
    const url = new URL(value.includes("://") ? value : "https://" + value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    if (url.pathname !== "/" || url.search || url.hash) return null;
    const host = normalizedHost(url.hostname);
    if (!host.includes(".") || host.startsWith(".") || host.endsWith(".")) return null;
    return host;
  } catch {
    return null;
  }
}

export function emptyBusinessProfile(): BusinessProfile {
  return { business_description: "", services: [], locations: [], important_pages: [], competitors: [], tracked_questions: [] };
}

export function parseBusinessProfile(input: unknown, siteUrl: string): BusinessProfile {
  const parsed = businessProfileInputSchema.parse(input);
  const issues: z.ZodIssue[] = [];
  const importantPages = parsed.important_pages.flatMap((value, index) => {
    const normalized = normalizeImportantPage(value, siteUrl);
    if (!normalized) {
      issues.push({ code: "custom", path: ["important_pages", index], message: "Important page URLs must belong to this site." });
      return [];
    }
    return [normalized];
  });
  const competitorsSeen = new Set<string>();
  const competitors = parsed.competitors.flatMap((value, index) => {
    const normalized = normalizeCompetitor(value);
    if (!normalized) {
      issues.push({ code: "custom", path: ["competitors", index], message: "Enter a competitor domain without a path or query." });
      return [];
    }
    if (competitorsSeen.has(normalized)) {
      issues.push({ code: "custom", path: ["competitors", index], message: "Competitor domains must be unique." });
      return [];
    }
    competitorsSeen.add(normalized);
    return [normalized];
  });
  if (issues.length) throw new z.ZodError(issues);
  return {
    ...parsed,
    services: [...new Set(parsed.services.map((value) => value.trim()).filter(Boolean))],
    locations: [...new Set(parsed.locations.map((value) => value.trim()).filter(Boolean))],
    tracked_questions: [...new Set(parsed.tracked_questions.map((value) => value.trim()).filter(Boolean))],
    important_pages: [...new Set(importantPages)],
    competitors,
  };
}