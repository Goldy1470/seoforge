import type { SupabaseClient } from "@supabase/supabase-js";
import { requireOrgId } from "../scope";

export type AuditLogInput = { actorId?: string | null; action: string; targetType?: string | null; targetId?: string | null; payload?: Record<string, unknown> };

export function createAuditLogRepo(client: SupabaseClient) {
  return {
    async record(orgId: string, input: AuditLogInput) {
      const org = requireOrgId({ orgId });
      const { data, error } = await client.from("audit_log").insert({
        org_id: org,
        actor_id: input.actorId ?? null,
        action: input.action,
        target_type: input.targetType ?? null,
        target_id: input.targetId ?? null,
        payload: input.payload ?? {},
      }).select("id,org_id,action,target_type,target_id,payload,created_at").single();
      if (error) throw new Error(error.message);
      return data;
    },
  };
}
