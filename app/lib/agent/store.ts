import type { AgentRunPayload, AgentRunState, AgentStep } from "./types";

export interface AgentRunStore {
  create(orgId: string, siteId: string, limits: AgentRunState["limits"]): Promise<AgentRunState>;
  setStep(runId: string, step: AgentStep, patch?: Record<string, unknown>): Promise<AgentRunState>;
  get(runId: string): Promise<AgentRunState | null>;
}

export function createMemoryAgentRunStore(): AgentRunStore {
  const runs = new Map<string, AgentRunState>();
  let seq = 0;
  return {
    async create(orgId, siteId, limits) {
      const runId = `run_${++seq}`;
      const state: AgentRunState = {
        runId,
        step: "observe",
        usage: { changes: 0, pagesFetched: 0, llmTokens: 0, dataSpendMicro: 0 },
        limits,
        payload: { orgId, siteId },
      };
      runs.set(runId, state);
      return state;
    },
    async setStep(runId, step, patch = {}) {
      const cur = runs.get(runId);
      if (!cur) throw new Error("run not found");
      const next = { ...cur, step, payload: { ...cur.payload, ...patch } };
      runs.set(runId, next);
      return next;
    },
    async get(runId) {
      return runs.get(runId) ?? null;
    },
  };
}
