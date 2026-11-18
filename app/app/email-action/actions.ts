"use server";
import { auth } from "@clerk/nextjs/server";
import { wait } from "@trigger.dev/sdk";
import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/db/client";
import { createRepositories } from "@/lib/db/repos";
import { createChangeLog } from "@/lib/db/repos/changes";
import { loadSiteContext } from "@/lib/agent/context";
import { createSiteConnector } from "@/lib/tools/site/factory";
import { approveOwnerChange, rejectOwnerChange, undoOwnerChange, requireOwnerAdmin } from "@/lib/owner-actions";
import { verifyEmailActionToken } from "@/lib/email/action-token";

export async function executeEmailAction(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const secret = process.env.EMAIL_ACTION_TOKEN_SECRET;
  if (!secret) throw new Error("Email actions are not configured.");
  const claims = verifyEmailActionToken(token, secret);
  if (!claims) throw new Error("This email action link is invalid or expired.");
  const clerk = await auth();
  const actor = requireOwnerAdmin({ userId: clerk.userId ?? null, orgId: clerk.orgId ?? null, orgRole: clerk.orgRole ?? null });
  if (actor.orgId !== claims.orgId) throw new Error("Select the organization that received this email link.");
  const db = createServiceClient();
  if (!db) throw new Error("Site data is unavailable.");
  const repos = createRepositories(db);
  const approval = claims.action === "undo" ? null : await repos.approvals.get(actor.orgId, claims.targetId);
  const change = claims.action === "undo" ? await repos.changes.get(actor.orgId, claims.targetId)
    : approval?.change_id ? await repos.changes.get(actor.orgId, approval.change_id) : null;
  if (!change || change.site_id !== claims.siteId || (approval && approval.site_id !== claims.siteId)) throw new Error("This action no longer matches the site change.");
  const deps = {
    approvals: repos.approvals,
    changes: repos.changes,
    sites: repos.sites,
    changeLog: createChangeLog(db),
    auditLog: repos.auditLog,
    completeWaitpoint: (tokenId: string, output: { status: "completed" }) => wait.completeToken(tokenId, output),
    loadSite: async (orgId: string, siteId: string) => {
      const context = await loadSiteContext(orgId, siteId, { client: db });
      return { context, connector: createSiteConnector(context) };
    },
  };
  const session = { userId: actor.userId, orgId: actor.orgId, orgRole: clerk.orgRole ?? null };
  if (claims.action === "approve") await approveOwnerChange(session, claims.targetId, deps);
  else if (claims.action === "reject") await rejectOwnerChange(session, claims.targetId, deps);
  else await undoOwnerChange(session, claims.targetId, deps);
  revalidatePath("/approvals"); revalidatePath("/changes"); revalidatePath("/dashboard");
}
