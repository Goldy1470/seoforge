"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { requireOwnerAdmin, approveOwnerChange, editAndApproveOwnerChange, rejectOwnerChange, saveOwnerSiteSettings, undoOwnerChange } from "@/lib/owner-actions";
import { createServiceClient } from "@/lib/db/client";
import { createRepositories } from "@/lib/db/repos";
import { createChangeLog } from "@/lib/db/repos/changes";
import { loadSiteContext } from "@/lib/agent/context";
import { createSiteConnector } from "@/lib/tools/site/factory";
import type { OwnerActionDeps, OwnerSession } from "@/lib/owner-actions";

async function getOwnerContext(): Promise<{ session: OwnerSession; deps: OwnerActionDeps }> {
  const clerk = await auth();
  const session: OwnerSession = { userId: clerk.userId ?? null, orgId: clerk.orgId ?? null, orgRole: clerk.orgRole ?? null };
  requireOwnerAdmin(session);
  const db = createServiceClient();
  if (!db) throw new Error("Site data is unavailable. Try again later.");
  const repos = createRepositories(db);
  return {
    session,
    deps: {
      approvals: repos.approvals,
      changes: repos.changes,
      sites: repos.sites,
      changeLog: createChangeLog(db),
      auditLog: repos.auditLog,
      loadSite: async (orgId, siteId) => {
        const context = await loadSiteContext(orgId, siteId, { client: db });
        return { context, connector: createSiteConnector(context) };
      },
    },
  };
}

export async function approveChangeAction(formData: FormData) {
  const { session, deps } = await getOwnerContext();
  await approveOwnerChange(session, String(formData.get("approvalId") ?? ""), deps);
  revalidatePath("/approvals");
  revalidatePath("/changes");
  revalidatePath("/dashboard");
}

export async function rejectChangeAction(formData: FormData) {
  const { session, deps } = await getOwnerContext();
  await rejectOwnerChange(session, String(formData.get("approvalId") ?? ""), deps);
  revalidatePath("/approvals");
  revalidatePath("/changes");
}

export async function editAndApproveChangeAction(formData: FormData) {
  const { session, deps } = await getOwnerContext();
  await editAndApproveOwnerChange(
    session,
    String(formData.get("approvalId") ?? ""),
    String(formData.get("proposedValue") ?? ""),
    deps,
  );
  revalidatePath("/approvals");
  revalidatePath("/changes");
}

export async function undoChangeAction(formData: FormData) {
  const { session, deps } = await getOwnerContext();
  await undoOwnerChange(session, String(formData.get("changeId") ?? ""), deps);
  revalidatePath("/changes");
  revalidatePath("/dashboard");
}

export async function saveSiteSettingsAction(formData: FormData) {
  const { session, deps } = await getOwnerContext();
  const parseLines = (key: string) => String(formData.get(key) ?? "").split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
  await saveOwnerSiteSettings(session, String(formData.get("siteId") ?? ""), {
    autonomy: String(formData.get("autonomy") ?? ""),
    protectedPaths: parseLines("protectedPaths"),
    topicsToAvoid: parseLines("topicsToAvoid"),
    brandVoiceNotes: String(formData.get("brandVoiceNotes") ?? ""),
    weeklyChangeCap: Number(formData.get("weeklyChangeCap")),
    dryRun: formData.get("dryRun") === "on",
    killSwitch: formData.get("killSwitch") === "on",
  }, deps);
  revalidatePath("/settings");
}
