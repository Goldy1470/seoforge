import type { UsageSnapshot } from "./types";

export type UsageRollupInput = {
  sites?: number;
  changesThisWeek?: number;
  pagesFetched?: number;
  newDraftsThisMonth?: number;
  aiCitationChecksThisMonth?: number;
  botEventsThisMonth?: number;
  seats?: number;
  dataSpendMicro?: number;
  llmTokens?: number;
};

/** Aggregate provider_costs + llm_usage (and site counters) into a billing snapshot. */
export function rollupUsage(input: UsageRollupInput): UsageSnapshot {
  return {
    sites: input.sites ?? 0,
    changesThisWeek: input.changesThisWeek ?? 0,
    pagesFetched: input.pagesFetched ?? 0,
    newDraftsThisMonth: input.newDraftsThisMonth ?? 0,
    aiCitationChecksThisMonth: input.aiCitationChecksThisMonth ?? 0,
    botEventsThisMonth: input.botEventsThisMonth ?? 0,
    seats: input.seats ?? 1,
    dataSpendMicro: input.dataSpendMicro ?? 0,
    llmTokens: input.llmTokens ?? 0,
  };
}
