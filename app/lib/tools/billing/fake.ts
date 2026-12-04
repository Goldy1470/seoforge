import type { UsageSnapshot } from "./types";

export const zeroUsage = (): UsageSnapshot => ({
  sites: 1,
  changesThisWeek: 0,
  pagesFetched: 0,
  newDraftsThisMonth: 0,
  aiCitationChecksThisMonth: 0,
  botEventsThisMonth: 0,
  seats: 1,
  dataSpendMicro: 0,
  llmTokens: 0,
});
