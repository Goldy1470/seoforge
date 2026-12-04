export type PlanLimits = {
  sites?: number;
  pages_fetched?: number;
  changes_per_week?: number;
  new_drafts_per_month?: number;
  ai_citation_checks_per_month?: number;
  bot_events_per_month?: number;
  seats?: number;
  white_label?: boolean;
  llm_tokens?: number;
  data_spend_micro?: number;
};

export type PlanConfig = { id: string; name: string; priceUsd: number; blurb: string; limits: PlanLimits };

export type UsageSnapshot = {
  sites: number;
  changesThisWeek: number;
  pagesFetched: number;
  newDraftsThisMonth: number;
  aiCitationChecksThisMonth: number;
  botEventsThisMonth: number;
  seats: number;
  dataSpendMicro: number;
  llmTokens: number;
};

export type BillingCheckResult = { allowed: boolean; allowWrites?: boolean; reason?: string; mode?: "agent" | "report" };
