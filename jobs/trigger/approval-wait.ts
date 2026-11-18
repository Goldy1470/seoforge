import { wait } from "@trigger.dev/sdk";
import type { RankraSupabase } from "../../app/lib/db/client";
import { waitForApprovalDecisions } from "../../app/lib/agent/approval-wait";

export async function waitForRunApprovals(db: RankraSupabase, orgId: string, siteId: string, runId: string) {
  const [{ data: changes, error: changeError }, { data: approvals, error: approvalError }] = await Promise.all([
    db.from("site_changes").select("id").eq("org_id", orgId).eq("site_id", siteId).eq("run_id", runId),
    db.from("approvals").select("id,change_id,status,waitpoint_token_id").eq("org_id", orgId).eq("site_id", siteId),
  ]);
  if (changeError) throw new Error(changeError.message);
  if (approvalError) throw new Error(approvalError.message);
  const changeIds = new Set((changes ?? []).map((row) => row.id));
  const pending = (approvals ?? []).filter((row) => row.status === "pending" && row.change_id && changeIds.has(row.change_id));
  return waitForApprovalDecisions({
    approvalIds: pending.map((row) => row.id),
    existingTokenId: pending.find((row) => row.waitpoint_token_id)?.waitpoint_token_id,
    deps: {
      createToken: async () => wait.createToken({ timeout: "7d", idempotencyKey: `approval-run-${runId}`, tags: [`org:${orgId}`, `site:${siteId}`] }),
      attachToken: async (ids, tokenId) => {
        const { error } = await db.from("approvals").update({ waitpoint_token_id: tokenId }).eq("org_id", orgId).eq("site_id", siteId).in("id", ids);
        if (error) throw new Error(error.message);
      },
      pendingIds: async (ids) => {
        const { data, error } = await db.from("approvals").select("id").eq("org_id", orgId).eq("site_id", siteId).eq("status", "pending").in("id", ids);
        if (error) throw new Error(error.message);
        return (data ?? []).map((row) => row.id);
      },
      completeToken: async (tokenId) => { await wait.completeToken(tokenId, { status: "completed" }); },
      waitForToken: async (tokenId) => await wait.forToken(tokenId),
    },
  });
}
