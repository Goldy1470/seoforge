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
  async function mark(orgId: string, changeId: string, status: SiteChangeRow["status"]): Promise<SiteChangeRow> {
    const org = requireOrgId({ orgId });
    const { data, error } = await client.from("site_changes").update({ status }).eq("org_id", org).eq("id", changeId).select("*").single();
    if (error) throw new Error(error.message);
    return data as SiteChangeRow;
  }

  return {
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
      }).select("*").single();
      if (error) {
        if (error.code === "23505") throw new Error("duplicate change idempotency key");
        throw new Error(error.message);
      }
      return data as SiteChangeRow;
    },
    markApplied: (orgId: string, changeId: string) => mark(orgId, changeId, "applied"),
    markDraft: (orgId: string, changeId: string) => mark(orgId, changeId, "draft"),
    markFailed: (orgId: string, changeId: string) => mark(orgId, changeId, "failed"),
    markReverted: (orgId: string, changeId: string) => mark(orgId, changeId, "reverted"),
  };
}
