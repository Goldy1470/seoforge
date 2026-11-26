"use server";

import { businessProfileInputSchema } from "@/lib/business-profile";

import { auth } from "@clerk/nextjs/server";
import { wait } from "@trigger.dev/sdk";
import { tasks } from "@trigger.dev/sdk";
import { revalidatePath } from "next/cache";
import { requireOwnerAdmin, approveOwnerChange, editAndApproveOwnerChange, rejectOwnerChange, saveOwnerSiteSettings, undoOwnerChange } from "@/lib/owner-actions";
import { createServiceClient } from "@/lib/db/client";
import { createRepositories } from "@/lib/db/repos";
import { createChangeLog } from "@/lib/db/repos/changes";
import { loadSiteContext } from "@/lib/agent/context";
import { createSiteConnector } from "@/lib/tools/site/factory";
import type { OwnerActionDeps, OwnerSession } from "@/lib/owner-actions";
import { canRunNow, REPORTING_SUBSCRIPTION_STATUSES } from "@/lib/agent/scheduling";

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
      completeWaitpoint: (tokenId, output) => wait.completeToken(tokenId, output),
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
  const businessProfile = businessProfileInputSchema.parse({
    business_description: String(formData.get("businessDescription") ?? ""),
    services: parseLines("services"),
    locations: parseLines("locations"),
    important_pages: parseLines("importantPages"),
    competitors: parseLines("competitors"),
    tracked_questions: parseLines("trackedQuestions"),
  });
  await saveOwnerSiteSettings(session, String(formData.get("siteId") ?? ""), {
    autonomy: String(formData.get("autonomy") ?? ""),
    protectedPaths: parseLines("protectedPaths"),
    topicsToAvoid: parseLines("topicsToAvoid"),
    brandVoiceNotes: String(formData.get("brandVoiceNotes") ?? ""),
    weeklyChangeCap: Number(formData.get("weeklyChangeCap")),
    dryRun: formData.get("dryRun") === "on",
    killSwitch: formData.get("killSwitch") === "on",
    businessProfile,
  }, deps);
  revalidatePath("/settings");
}

export async function runSiteNowAction(formData: FormData) {
  const { session } = await getOwnerContext();
  const siteId = String(formData.get("siteId") ?? "");
  if (!siteId) throw new Error("Choose a site to run.");
  const db = createServiceClient();
  if (!db) throw new Error("Site data is unavailable.");
  const repos = createRepositories(db);
  const site = await repos.sites.get(session.orgId!, siteId);
  if (!site || site.status !== "active") throw new Error("This site is not active.");
  if (site.settings.kill_switch === true) throw new Error("Resume this site in settings before starting a run.");
  const { data: subscription, error: subscriptionError } = await db.from("subscriptions").select("id")
    .eq("org_id", session.orgId!).in("status", [...REPORTING_SUBSCRIPTION_STATUSES]).limit(1).maybeSingle();
  if (subscriptionError) throw new Error(subscriptionError.message);
  if (!subscription) throw new Error("An active subscription is required to run the agent.");
  // past_due still runs: the worker's billing gate keeps it report-only.
  const latest = (await repos.runs.list(session.orgId!, { siteId, limit: 100 })).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!canRunNow(latest?.created_at ?? null)) throw new Error("A run started recently. Try again in 15 minutes.");
  const idempotencyKey = `manual:${siteId}:${Math.floor(Date.now() / (15 * 60_000))}`;
  await tasks.trigger("rankra-weekly-site-run", {
    orgId: session.orgId!, siteId, dryRun: false, killSwitch: false, idempotencyKey,
  } as never, { idempotencyKey, concurrencyKey: session.orgId! });
  revalidatePath("/dashboard"); revalidatePath("/reports");
}
