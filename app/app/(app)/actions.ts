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
import { recordProductEvent } from "@/lib/analytics/product-events";
import { isProtectedPath } from "@/lib/tools/site/guardrails";
import { loadBillingUsage } from "@/lib/billing/usage";
import { planById } from "@/lib/tools/billing/plans";
import { canApplyPreview } from "@/lib/preview/apply";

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
  const approvalId = String(formData.get("approvalId") ?? "");
  const result = await approveOwnerChange(session, approvalId, deps);
  const db = createServiceClient();
  if (db && result.handled) try { await recordProductEvent(db, { orgId: session.orgId!, userId: session.userId, event: "approval_decided", idempotencyKey: `approval:${approvalId}:approved`, properties: { decision: "approved" } }); } catch { /* analytics must not change the approval outcome */ }
  revalidatePath("/approvals");
  revalidatePath("/changes");
  revalidatePath("/dashboard");
}

export async function rejectChangeAction(formData: FormData) {
  const { session, deps } = await getOwnerContext();
  const approvalId = String(formData.get("approvalId") ?? "");
  const result = await rejectOwnerChange(session, approvalId, deps);
  const db = createServiceClient();
  if (db && result.handled) try { await recordProductEvent(db, { orgId: session.orgId!, userId: session.userId, event: "approval_decided", idempotencyKey: `approval:${approvalId}:rejected`, properties: { decision: "rejected" } }); } catch { /* analytics must not change the approval outcome */ }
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
  const changeId = String(formData.get("changeId") ?? "");
  const result = await undoOwnerChange(session, changeId, deps);
  const db = createServiceClient();
  if (db && result.reverted) try { await recordProductEvent(db, { orgId: session.orgId!, userId: session.userId, event: "change_undone", idempotencyKey: `change:${changeId}:undo` }); } catch { /* analytics must not change the undo outcome */ }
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
    ga4PropertyId: String(formData.get("ga4PropertyId") ?? ""),
    ga4KeyEvents: parseLines("ga4KeyEvents"),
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

/** Applies only selected stored AUTO previews, after payment and a live before-value check. */
export async function applyPreviewChangesAction(formData: FormData) {
  const { session, deps } = await getOwnerContext();
  const orgId = session.orgId!;
  const db = createServiceClient();
  if (!db) throw new Error("Site data is unavailable.");
  const selected = formData.getAll("changeId").map(String).filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 50);
  if (!selected.length) throw new Error("Choose at least one safe preview to apply.");
  const { data: subscription, error } = await db.from("subscriptions").select("status,plan_id").eq("org_id", orgId).maybeSingle();
  if (error) throw new Error("Could not check your plan.");
  if (subscription?.status !== "active") {
    const billingUrl = new URL("/billing", process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000");
    throw new Error(`An active paid plan is required. Upgrade first: ${billingUrl.pathname}`);
  }
  const plan = subscription ? planById(subscription.plan_id) : undefined;
  const usage = await loadBillingUsage(db, orgId);
  const weeklyCap = plan?.limits.changes_per_week ?? 0;
  if (!plan || usage.changesThisWeek + selected.length > weeklyCap) {
    throw new Error(`This would exceed your plan's remaining weekly changes (${Math.max(0, weeklyCap - usage.changesThisWeek)} available). Choose fewer previews or wait for the limit to reset.`);
  }
  const repos = createRepositories(db);
  let applied = 0; let skipped = 0;
  for (const id of selected) {
    const change = await repos.changes.get(orgId, id);
    if (!change || change.status !== "preview" || change.risk_tier !== "AUTO") { skipped += 1; continue; }
    const { context, connector } = await deps.loadSite(orgId, change.site_id);
    if (context.site.status !== "active" || context.settings.killSwitch || isProtectedPath(new URL(change.target_url).pathname, context.settings.protectedPaths)) { skipped += 1; continue; }
    const ref = { id: change.target_id, kind: change.target_kind as "page" | "post" | "product" | "collection", url: change.target_url };
    const fields = await connector.getSeoFields(ref);
    const current = change.field === "title" ? fields.title : change.field === "metaDescription" ? fields.metaDescription
      : change.field === "canonical" ? fields.canonical : change.field === "robots" ? fields.robots
        : change.field === "schema" ? fields.schemaJsonLd : undefined;
    const eligibility = canApplyPreview({ status: change.status, riskTier: change.risk_tier, siteActive: context.site.status === "active",
      paused: context.settings.killSwitch, protectedPage: isProtectedPath(new URL(change.target_url).pathname, context.settings.protectedPaths),
      currentValue: current, beforeValue: change.before_value });
    if (!eligibility.allowed) { skipped += 1; continue; }
    const { data: claimed, error: claimError } = await db.from("site_changes").update({ status: "pending" })
      .eq("org_id", orgId).eq("site_id", change.site_id).eq("id", id).eq("risk_tier", "AUTO").eq("status", "preview").select("id").maybeSingle();
    if (claimError) throw new Error("Could not reserve this preview for a safe apply.");
    if (!claimed) { skipped += 1; continue; }
    const desired = String(change.after_value ?? "");
    let result;
    try {
      result = change.field === "schema" ? await connector.setSchema(ref, desired)
        : change.field === "altText" ? await connector.setAltText(ref, change.target_id, desired)
          : await connector.setSeoFields(ref, { [change.field]: desired }, "AUTO");
    } catch (error) {
      await db.from("site_changes").update({ status: "preview" }).eq("org_id", orgId).eq("site_id", change.site_id).eq("id", id).eq("status", "pending");
      throw error;
    }
    if (result.status !== "applied") {
      await db.from("site_changes").update({ status: "preview" }).eq("org_id", orgId).eq("site_id", change.site_id).eq("id", id).eq("status", "pending");
      skipped += 1; continue;
    }
    await repos.changes.update(orgId, id, { status: "applied", platform_change_id: result.changeId });
    await repos.auditLog.record(orgId, { actorId: session.userId, action: "preview.applied", targetType: "site_change", targetId: id, payload: { siteId: change.site_id } });
    try { await recordProductEvent(db, { orgId, siteId: change.site_id, userId: session.userId, event: "first_change_applied", idempotencyKey: `first-change-applied:${orgId}` }); } catch { /* telemetry is best effort */ }
    applied += 1;
  }
  revalidatePath("/preview"); revalidatePath("/changes"); revalidatePath("/dashboard");
  if (!applied) throw new Error(`No changes were applied. ${skipped} preview(s) changed or could not be applied safely; run a fresh preview.`);
}
