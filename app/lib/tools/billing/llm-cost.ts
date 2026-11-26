function rateFromEnv(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

/** Estimated USD micro-cost; rates default to Claude Opus 5.5 and can be overridden for the account's contract. */
export function estimateLlmCostMicro(inputTokens: number, outputTokens: number): number {
  const inputRate = rateFromEnv("RANKRA_LLM_INPUT_USD_PER_MILLION", 8);
  const outputRate = rateFromEnv("RANKRA_LLM_OUTPUT_USD_PER_MILLION", 40);
  return Math.round(Math.max(0, inputTokens) * inputRate + Math.max(0, outputTokens) * outputRate);
}
