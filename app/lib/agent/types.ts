export type AgentStep = "observe" | "plan" | "act" | "verify" | "report" | "completed" | "aborted";

export type RunLimits = {
  maxChanges: number;
  maxPagesFetched: number;
  maxLlmTokens: number;
  maxDataSpendMicro: number;
};

export type RunUsage = {
  changes: number;
  pagesFetched: number;
  llmTokens: number;
  dataSpendMicro: number;
};

export type AgentRunPayload = {
  orgId: string;
  siteId: string;
  dryRun: boolean;
  killSwitch: boolean;
  idempotencyKey?: string;
};

export type AgentRunState = {
  runId: string;
  step: AgentStep;
  usage: RunUsage;
  limits: RunLimits;
  payload: Record<string, unknown>;
};
