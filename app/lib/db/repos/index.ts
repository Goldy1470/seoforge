import type { SupabaseClient } from "@supabase/supabase-js";
import { createAuditLogRepo } from "./audit";
import { createSiteRepo } from "./sites";
import { requireOrgId } from "../scope";
import type { AlertRow, ApprovalRow, AgentRunRow, LlmUsageRow, OpportunityRow, OutcomeRow, ProviderCostRow, ReportRow, SiteChangeRow } from "../types";

export type TenantTable = "agent_runs" | "site_changes" | "approvals" | "opportunities" | "reports" | "outcomes" | "llm_usage" | "provider_costs" | "alerts";
export type RepoRowMap = {
  agent_runs: AgentRunRow; site_changes: SiteChangeRow; approvals: ApprovalRow;
  opportunities: OpportunityRow; reports: ReportRow; outcomes: OutcomeRow;
  llm_usage: LlmUsageRow; provider_costs: ProviderCostRow; alerts: AlertRow;
};
export type TenantRepo<T extends TenantTable> = {
  list(orgId: string, options?: { siteId?: string; limit?: number }): Promise<RepoRowMap[T][]>;
  get(orgId: string, id: string): Promise<RepoRowMap[T] | null>;
  insert(orgId: string, row: Omit<RepoRowMap[T], "id" | "created_at" | "org_id"> & Partial<Pick<RepoRowMap[T], "id" | "created_at">>): Promise<RepoRowMap[T]>;
  update(orgId: string, id: string, patch: Partial<RepoRowMap[T]>): Promise<RepoRowMap[T] | null>;
  remove(orgId: string, id: string): Promise<void>;
};

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T | null {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export function createTenantRepo<T extends TenantTable>(client: SupabaseClient, table: T): TenantRepo<T> {
  return {
    async list(orgId, options = {}) {
      const org = requireOrgId({ orgId });
      let query = client.from(table).select("*").eq("org_id", org);
      if (options.siteId) query = query.eq("site_id", options.siteId);
      if (options.limit !== undefined) query = query.limit(options.limit);
      const rows = unwrap(await query);
      return (rows ?? []) as RepoRowMap[T][];
    },
    async get(orgId, id) {
      const org = requireOrgId({ orgId });
      const row = unwrap(await client.from(table).select("*").eq("org_id", org).eq("id", id).maybeSingle());
      return row as RepoRowMap[T] | null;
    },
    async insert(orgId, row) {
      const org = requireOrgId({ orgId });
      const data = unwrap(await client.from(table).insert({ ...row, org_id: org }).select("*").single());
      if (!data) throw new Error(`insert into ${table} returned no row`);
      return data as RepoRowMap[T];
    },
    async update(orgId, id, patch) {
      const org = requireOrgId({ orgId });
      const data = unwrap(await client.from(table).update(patch as never).eq("org_id", org).eq("id", id).select("*").maybeSingle());
      return data as RepoRowMap[T] | null;
    },
    async remove(orgId, id) {
      const org = requireOrgId({ orgId });
      unwrap(await client.from(table).delete().eq("org_id", org).eq("id", id));
    },
  };
}

export function createRepositories(client: SupabaseClient) {
  return {
    runs: createTenantRepo(client, "agent_runs"),
    changes: createTenantRepo(client, "site_changes"),
    approvals: createTenantRepo(client, "approvals"),
    opportunities: createTenantRepo(client, "opportunities"),
    reports: createTenantRepo(client, "reports"),
    outcomes: createTenantRepo(client, "outcomes"),
    llmUsage: createTenantRepo(client, "llm_usage"),
    providerCosts: createTenantRepo(client, "provider_costs"),
    alerts: createTenantRepo(client, "alerts"),
    auditLog: createAuditLogRepo(client),
    sites: createSiteRepo(client),
  };
}
