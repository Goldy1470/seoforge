/** Documented treg endpoint ids — see docs/DECISIONS.md Phase 3 table. */
export const TREG_ENDPOINTS = {
  keywordVolume: "dataforseo.google.keywords.volume",
  keywordIdeas: "dataforseo.google.keywords.ideas",
  serpOrganic: "dataforseo.google.serp.organic",
  rankedKeywords: "dataforseo.google.domain.ranked_keywords",
  backlinksSummary: "dataforseo.web.backlinks.summary",
  backlinkCompetitors: "dataforseo.web.backlinks.competitors",
  pageAudit: "dataforseo.web.page.audit",
  aiOverviewSerpApi: "serpapi.x.google-ai-mode",
  aiOverviewAnyApi: "anyapi.google.serp.ai_overview",
} as const;

export type TregEndpointId = (typeof TREG_ENDPOINTS)[keyof typeof TREG_ENDPOINTS];
