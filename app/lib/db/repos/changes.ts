import type { SupabaseClient } from "@supabase/supabase-js";
import { requireOrgId } from "../scope";
import type { Json, RiskTier, SiteChangeRow } from "../types";

export type ChangeInput = {
  orgId: string;
  siteId: string;
  runId: string;
  opportunityId: string;
  riskTier: RiskTier;
  target: { platform: string; kind: string; id: string; url: string };
  field: string;
  before: Json;
  after: Json;
  reason: string;
};

export function createChangeLog(client: SupabaseClient) {
  async function mark(orgId: string, changeId: string, status: SiteChangeRow["status"], platformChangeId?: string): Promise<SiteChangeRow> {
    const org = requireOrgId({ orgId });
    const { data, error } = await client.from("site_changes").update({ status, ...(platformChangeId ? { platform_change_id: platformChangeId } : {}) }).eq("org_id", org).eq("id", changeId).select("*").single();
    if (error) throw new Error(error.message);
    return data as SiteChangeRow;
  }

  return {
    async get(orgId: string, changeId: string): Promise<SiteChangeRow | null> {
      const org = requireOrgId({ orgId });
      const { data, error } = await client.from("site_changes").select("*").eq("org_id", org).eq("id", changeId).maybeSingle();
      if (error) throw new Error(error.message);
      return data as SiteChangeRow | null;
    },
    async record(input: ChangeInput): Promise<SiteChangeRow> {
      const orgId = requireOrgId({ orgId: input.orgId });
      const idempotencyKey = `${input.runId}:${input.opportunityId}:${input.field}`;
      const { data, error } = await client.from("site_changes").insert({
        org_id: orgId,
        site_id: input.siteId,
        run_id: input.runId,
        risk_tier: input.riskTier,
        status: "pending",
        target_platform: input.target.platform,
        target_kind: input.target.kind,
        target_id: input.target.id,
        target_url: input.target.url,
        field: input.field,
        before_value: input.before,
        after_value: input.after,
        before_snapshot: { [input.field]: input.before },
        after_snapshot: { [input.field]: input.after },
        reason: input.reason,
        idempotency_key: idempotencyKey,
        platform_change_id: null,
      }).select("*").single();
      if (error) {
        if (error.code === "23505") {
          const { data: existing, error: lookupError } = await client.from("site_changes").select("*").eq("org_id", orgId).eq("idempotency_key", idempotencyKey).maybeSingle();
          if (lookupError) throw new Error(lookupError.message);
          if (existing) return existing as SiteChangeRow;
        }
        throw new Error(error.message);
      }
      return data as SiteChangeRow;
    },
    markApplied: (orgId: string, changeId: string, platformChangeId?: string) => mark(orgId, changeId, "applied", platformChangeId),
    markDraft: (orgId: string, changeId: string, platformChangeId?: string) => mark(orgId, changeId, "draft", platformChangeId),
    markPreview: (orgId: string, changeId: string) => mark(orgId, changeId, "preview"),
    markFailed: (orgId: string, changeId: string) => mark(orgId, changeId, "failed"),
    markReverted: (orgId: string, changeId: string) => mark(orgId, changeId, "reverted"),
  };
}
