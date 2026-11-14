import type { RunLimits, RunUsage } from "./types";

export const DEFAULT_LIMITS: RunLimits = {
  maxChanges: 25,
  maxPagesFetched: 50,
  maxLlmTokens: 100_000,
  maxDataSpendMicro: 5_000_000,
};

export function limitExceeded(usage: RunUsage, limits: RunLimits): string | null {
  if (usage.changes >= limits.maxChanges) return "Max changes per run";
  if (usage.pagesFetched >= limits.maxPagesFetched) return "Max pages fetched";
  if (usage.llmTokens >= limits.maxLlmTokens) return "Max LLM tokens";
  if (usage.dataSpendMicro >= limits.maxDataSpendMicro) return "Max data spend";
  return null;
}
