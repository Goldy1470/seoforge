import type { AgentRunPayload, AgentRunState, AgentStep } from "./types";
import { createServiceClient, type RankraSupabase } from "../db/client";
import { requireOrgId } from "../db/scope";
import { toAgentRunState, type RunStateRow } from "../db/types";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface AgentRunStore {
  create(orgId: string, siteId: string, limits: AgentRunState["limits"], payload?: AgentRunPayload): Promise<AgentRunState>;
  setStep(orgId: string, runId: string, step: AgentStep, patch?: Record<string, unknown>, usage?: AgentRunState["usage"]): Promise<AgentRunState>;
  get(orgId: string, runId: string): Promise<AgentRunState | null>;
}

export function createMemoryAgentRunStore(): AgentRunStore {
  const runs = new Map<string, AgentRunState>();
  let seq = 0;
  return {
    async create(orgId, siteId, limits, payload) {
      const scopedOrgId = requireOrgId({ orgId });
      if (payload && (payload.orgId !== scopedOrgId || payload.siteId !== siteId)) throw new Error("run payload scope does not match create scope");
      const key = payload?.idempotencyKey;
      if (key) {
        const existing = [...runs.values()].find((row) => row.payload.orgId === scopedOrgId && row.payload.siteId === siteId && row.payload.idempotencyKey === key);
        if (existing) return existing;
      }
      const runId = `run_${++seq}`;
      const state: AgentRunState = {
        runId,
        step: "observe",
        usage: { changes: 0, pagesFetched: 0, llmTokens: 0, dataSpendMicro: 0 },
        limits,
        payload: payload ?? { orgId, siteId, dryRun: true, killSwitch: false },
      };
      runs.set(runId, state);
      return state;
    },
    async setStep(orgId, runId, step, patch = {}, usage) {
      const cur = runs.get(runId);
      if (!cur) throw new Error("run not found");
      if (cur.payload.orgId !== orgId) throw new Error("run does not belong to org");
      const next = { ...cur, step, usage: usage ?? cur.usage, payload: { ...cur.payload, ...patch } };
      runs.set(runId, next);
      return next;
    },
    async get(orgId, runId) {
      const state = runs.get(runId);
      if (!state) return null;
      if (state.payload.orgId !== orgId) return null;
      return state;
    },
  };
}

export function createSupabaseAgentRunStore(client: SupabaseClient): AgentRunStore {
  return {
    async create(orgId, siteId, limits, payload) {
      const org = requireOrgId({ orgId });
      if (payload && (payload.orgId !== org || payload.siteId !== siteId)) throw new Error("run payload scope does not match create scope");
      const initial: AgentRunPayload = payload ?? { orgId: org, siteId, dryRun: true, killSwitch: false };
      if (initial.idempotencyKey) {
        const { data: existing, error: lookupError } = await client.from("agent_runs").select("id,org_id,site_id,step,payload,usage,limits")
          .eq("org_id", org).eq("site_id", siteId).contains("payload", { idempotencyKey: initial.idempotencyKey }).maybeSingle();
        if (lookupError) throw new Error(lookupError.message);
        if (existing) return toAgentRunState(existing as RunStateRow);
      }
      const { data, error } = await client.from("agent_runs").insert({
        org_id: org,
        site_id: siteId,
        status: "running",
        step: "observe",
        payload: initial,
        usage: { changes: 0, pagesFetched: 0, llmTokens: 0, dataSpendMicro: 0 },
        limits,
        started_at: new Date().toISOString(),
      }).select("id,org_id,site_id,step,payload,usage,limits").single();
      if (error?.code === "23505" && initial.idempotencyKey) {
        const { data: existing, error: lookupError } = await client.from("agent_runs").select("id,org_id,site_id,step,payload,usage,limits")
          .eq("org_id", org).eq("site_id", siteId).contains("payload", { idempotencyKey: initial.idempotencyKey }).single();
        if (lookupError) throw new Error(lookupError.message);
        return toAgentRunState(existing as RunStateRow);
      }
      if (error) throw new Error(error.message);
      return toAgentRunState(data as RunStateRow);
    },
    async setStep(orgId, runId, step, patch = {}, usage) {
      const org = requireOrgId({ orgId });
      const current = await this.get(org, runId);
      if (!current) throw new Error("run not found");
      const payload = { ...current.payload, ...patch };
      const terminal = step === "completed" || step === "aborted";
      const { data, error } = await client.from("agent_runs").update({
        step,
        status: step === "completed" ? "completed" : step === "aborted" ? "aborted" : "running",
        payload,
        ...(usage ? { usage } : {}),
        ...(terminal ? { finished_at: new Date().toISOString() } : {}),
      }).eq("org_id", org).eq("id", runId).select("id,org_id,site_id,step,payload,usage,limits").single();
      if (error) throw new Error(error.message);
      return toAgentRunState(data as RunStateRow);
    },
    async get(orgId, runId) {
      const org = requireOrgId({ orgId });
      const { data, error } = await client.from("agent_runs").select("id,org_id,site_id,step,payload,usage,limits").eq("org_id", org).eq("id", runId).maybeSingle();
      if (error) throw new Error(error.message);
      return data ? toAgentRunState(data as RunStateRow) : null;
    },
  };
}

export function createAgentRunStore(client: RankraSupabase | null = createServiceClient()): AgentRunStore {
  if (!client) {
    console.info("Rankra agent run store: memory (Supabase is not configured)");
    return createMemoryAgentRunStore();
  }
  console.info("Rankra agent run store: Supabase");
  return createSupabaseAgentRunStore(client);
}
