import type { AgentRunState, AgentStep, RunLimits, RunUsage } from "../agent/types";

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];
export type RiskTier = "AUTO" | "APPROVAL" | "NEVER";
export type RunStatus = "pending" | "running" | "waiting_approval" | "completed" | "failed" | "aborted";
export type ChangeStatus = "pending" | "preview" | "draft" | "applied" | "reverted" | "failed";
export type ApprovalStatus = "pending" | "approved" | "rejected" | "expired";

export type TenantRow = { id: string; org_id: string; site_id: string; created_at: string };
export type AgentRunRow = TenantRow & {
  status: RunStatus; step: AgentStep | null; payload: Record<string, unknown>;
  usage: RunUsage; limits: RunLimits; started_at: string | null; finished_at: string | null;
};
export type SiteChangeRow = TenantRow & {
  run_id: string | null; risk_tier: RiskTier; status: ChangeStatus;
  target_platform: string; target_kind: string; target_id: string; target_url: string;
  field: string; before_value: Json | null; after_value: Json | null; reason: string | null; idempotency_key: string | null;
  before_snapshot: Json | null; after_snapshot: Json | null;
  platform_change_id: string | null;
};
export type ApprovalRow = TenantRow & {
  change_id: string | null; status: ApprovalStatus; requested_by: string | null;
  decided_by: string | null; decided_at: string | null;
  waitpoint_token_id?: string | null;
};
export type OpportunityRow = TenantRow & { title: string; score: number | null; payload: Record<string, unknown> };
export type ReportRow = TenantRow & { kind: string; payload: Record<string, unknown> };
export type OutcomeRow = TenantRow & {
  change_id: string | null; metric: string; before_value: number | null; after_value: number | null;
  verdict: string | null; measured_at: string | null;
  before_start?: string | null; before_end?: string | null; after_start?: string | null; after_end?: string | null; due_at?: string | null;
};
export type LlmUsageRow = Omit<TenantRow, "site_id"> & {
  site_id: string | null; model: string; input_tokens: number; output_tokens: number; cost_micro: number;
};
export type ProviderCostRow = Omit<TenantRow, "site_id"> & {
  site_id: string | null; provider: string; operation: string; cost_micro: number; meta: Record<string, unknown>;
};
export type AlertRow = Omit<TenantRow, "site_id"> & {
  site_id: string | null; severity: string; message: string; payload: Record<string, unknown>;
};
export type SiteRow = { id: string; org_id: string; url: string; platform: string | null; status: string; settings: Record<string, unknown>; created_at: string };

export type RunStateRow = Pick<AgentRunRow, "id" | "org_id" | "site_id" | "step" | "payload" | "usage" | "limits">;

export function toAgentRunState(row: RunStateRow): AgentRunState {
  return { runId: row.id, step: row.step ?? "observe", usage: row.usage, limits: row.limits, payload: row.payload };
}
