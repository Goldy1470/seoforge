export type PlanLimits = {
  sites?: number;
  changes_per_week?: number;
  pages_fetched?: number;
  llm_tokens?: number;
  data_spend_micro?: number;
};

export type PlanConfig = { id: string; name: string; limits: PlanLimits };

export type UsageSnapshot = {
  sites: number;
  changesThisWeek: number;
  pagesFetched: number;
  dataSpendMicro: number;
  llmTokens: number;
};

export type BillingCheckResult = { allowed: boolean; reason?: string };
