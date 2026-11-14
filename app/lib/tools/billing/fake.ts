import type { UsageSnapshot } from "./types";

export const zeroUsage = (): UsageSnapshot => ({
  sites: 1,
  changesThisWeek: 0,
  pagesFetched: 0,
  dataSpendMicro: 0,
  llmTokens: 0,
});
