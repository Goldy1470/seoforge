export type CitationPlatform = "google_aio" | "api_answer";

export type CitationRef = { url: string; title?: string; source?: string };

export type CitationParseResult = {
  query: string;
  platform: CitationPlatform;
  totalReferences: number;
  ownDomainCount: number;
  competitorDomains: string[];
  firstMentionPosition: number | null;
  citedUrls: string[];
  disclaimer: string;
};

export type CitationCheckRecord = {
  id: string;
  orgId: string;
  siteId: string;
  query: string;
  platform: CitationPlatform;
  result: CitationParseResult;
  costMicro: number;
  createdAt: string;
};

export type WeeklyCitationState = {
  weekKey: string;
  siteId: string;
  byPlatform: Record<
    CitationPlatform,
    { checks: number; cited: number; weakQueries: string[] }
  >;
};

export type CitationOpportunity = {
  title: string;
  query: string;
  reason: string;
  platform: CitationPlatform;
};
