import type { CitationPlatform, CitationParseResult, CitationRef } from "./types";

const API_DISCLAIMER =
  "API answer — may differ from consumer chat apps. Not scraped from consumer UIs.";

export function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function hostMatches(url: string, ownHost: string): boolean {
  const h = hostOf(url);
  if (!h) return false;
  const own = ownHost.replace(/^www\./, "");
  return h === own || h.endsWith(`.${own}`);
}

export function parseCitationRefs(input: {
  query: string;
  platform: CitationPlatform;
  references: CitationRef[];
  ownHost: string;
  competitors?: string[];
}): CitationParseResult {
  const competitors = input.competitors ?? [];
  const citedUrls: string[] = [];
  let ownDomainCount = 0;
  const competitorHits = new Set<string>();
  let firstMentionPosition: number | null = null;

  input.references.forEach((ref, idx) => {
    citedUrls.push(ref.url);
    if (hostMatches(ref.url, input.ownHost)) {
      ownDomainCount += 1;
      if (firstMentionPosition === null) firstMentionPosition = idx + 1;
    }
    const h = hostOf(ref.url);
    if (h && competitors.some((c) => h === c || h.endsWith(`.${c}`))) {
      competitorHits.add(h);
    }
  });

  return {
    query: input.query,
    platform: input.platform,
    totalReferences: input.references.length,
    ownDomainCount,
    competitorDomains: [...competitorHits],
    firstMentionPosition,
    citedUrls,
    disclaimer: input.platform === "api_answer" ? API_DISCLAIMER : "Google AI Overview via data provider.",
  };
}

/** Extract URLs from API answer prose (no consumer UI scraping). */
export function urlsFromAnswerText(text: string): CitationRef[] {
  const re = /https?:\/\/[^\s)\]"'<>]+/gi;
  const found = text.match(re) ?? [];
  return [...new Set(found)].map((url) => ({ url }));
}
