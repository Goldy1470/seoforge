import { parseBusinessProfile } from "./business-profile";
import type { SiteChangeRow, SiteRow } from "./db/types";
import type { TenantRepo } from "./db/repos";
import type { ChangeLogPort, AuditWriter } from "./agent/act";
import { revertChange } from "./agent/act";
import { isProtectedPath } from "./tools/site/guardrails";
import type { SiteConnector, WriteResult } from "./tools/site/types";
import type { SiteContext } from "./agent/context";

export type OwnerSession = { userId: string | null; orgId: string | null; orgRole: string | null };
export type OwnerSite = { context: SiteContext; connector: SiteConnector };
export type OwnerActionDeps = {
  approvals: TenantRepo<"approvals">;
  changes: TenantRepo<"site_changes">;
  sites: { get(orgId: string, siteId: string): Promise<SiteRow | null>; updateSettings(orgId: string, siteId: string, settings: Record<string, unknown>): Promise<SiteRow | null> };
  loadSite(orgId: string, siteId: string): Promise<OwnerSite>;
  changeLog: ChangeLogPort;
  auditLog: AuditWriter;
  completeWaitpoint?: (tokenId: string, output: { status: "completed" }) => Promise<unknown>;
};

export function requireOwnerAdmin(session: OwnerSession): { userId: string; orgId: string } {
  if (!session.userId || !session.orgId) throw new Error("Sign in and select an organization first.");
  if (session.orgRole !== "org:admin" && session.orgRole !== "org:owner") throw new Error("Only an organization owner or admin can manage site changes.");
  return { userId: session.userId, orgId: session.orgId };
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function targetKind(value: string): "page" | "post" | "product" | "collection" {
  return value === "post" || value === "product" || value === "collection" ? value : "page";
}

async function completeApprovalWaitpoint(orgId: string, approval: { site_id: string; waitpoint_token_id?: string | null }, deps: OwnerActionDeps) {
  if (!approval.waitpoint_token_id || !deps.completeWaitpoint) return;
  const siblings = await deps.approvals.list(orgId, { siteId: approval.site_id });
  if (!siblings.some((row) => row.waitpoint_token_id === approval.waitpoint_token_id && row.status === "pending")) {
    await deps.completeWaitpoint(approval.waitpoint_token_id, { status: "completed" });
  }
}

async function applyProposal(change: SiteChangeRow, connector: SiteConnector): Promise<WriteResult | null> {
  const value = stringValue(change.after_value);
  if (change.field === "schema") {
    if (!value) return null;
    return connector.setSchema({ id: change.target_id, kind: targetKind(change.target_kind), url: change.target_url }, value);
  }
  const field = change.field === "title" ? "title"
    : change.field === "metaDescription" ? "metaDescription"
      : change.field === "canonical" ? "canonical"
        : change.field === "robots" ? "robots" : null;
  if (!field || value === null) return null;
  return connector.setSeoFields({ id: change.target_id, kind: targetKind(change.target_kind), url: change.target_url }, { [field]: value }, "AUTO");
}

export async function approveOwnerChange(session: OwnerSession, approvalId: string, deps: OwnerActionDeps): Promise<{ handled: boolean; reason?: string }> {
  const actor = requireOwnerAdmin(session);
  const approval = await deps.approvals.get(actor.orgId, approvalId);
  if (!approval || approval.status !== "pending") return { handled: false, reason: "This approval was already handled or no longer exists." };
  if (!approval.change_id) return { handled: false, reason: "This approval is missing its change." };
  const change = await deps.changes.get(actor.orgId, approval.change_id);
  if (!change || change.site_id !== approval.site_id) return { handled: false, reason: "The change does not belong to this organization." };
  if (change.status === "reverted" || change.status === "failed") return { handled: false, reason: "This change can no longer be approved." };
  const { context, connector } = await deps.loadSite(actor.orgId, change.site_id);
  if (isProtectedPath(new URL(change.target_url).pathname, context.settings.protectedPaths)) return { handled: false, reason: "This page is protected in site settings." };
  let platformChangeId: string | null = null;
  if (change.platform_change_id) {
    const published = await connector.publishApproved(change.platform_change_id);
    if (published.status !== "applied") return { handled: false, reason: "The platform did not publish this draft." };
    platformChangeId = published.changeId;
  } else {
    const applied = await applyProposal(change, connector);
    if (!applied || applied.status === "skipped") return { handled: false, reason: "This change type cannot be applied from the approval inbox." };
    if (applied.status === "draft") {
      const published = await connector.publishApproved(applied.changeId);
      if (published.status !== "applied") return { handled: false, reason: "The platform did not publish this change." };
      platformChangeId = published.changeId;
    } else {
      platformChangeId = applied.changeId;
    }
  }
  await deps.changes.update(actor.orgId, change.id, { status: "applied", platform_change_id: platformChangeId });
  await deps.approvals.update(actor.orgId, approval.id, { status: "approved", decided_by: actor.userId, decided_at: new Date().toISOString() });
  await completeApprovalWaitpoint(actor.orgId, approval, deps);
  await deps.auditLog.record(actor.orgId, { actorId: actor.userId, action: "approval.approved", targetType: "site_change", targetId: change.id, payload: { siteId: change.site_id } });
  return { handled: true };
}

export async function rejectOwnerChange(session: OwnerSession, approvalId: string, deps: OwnerActionDeps): Promise<{ handled: boolean; reason?: string }> {
  const actor = requireOwnerAdmin(session);
  const approval = await deps.approvals.get(actor.orgId, approvalId);
  if (!approval || approval.status !== "pending") return { handled: false, reason: "This approval was already handled or no longer exists." };
  if (approval.change_id) {
    const change = await deps.changes.get(actor.orgId, approval.change_id);
    if (change?.platform_change_id && change.status === "draft") {
      const { connector } = await deps.loadSite(actor.orgId, change.site_id);
      await connector.revert(change.platform_change_id);
    }
  }
  await deps.approvals.update(actor.orgId, approval.id, { status: "rejected", decided_by: actor.userId, decided_at: new Date().toISOString() });
  await completeApprovalWaitpoint(actor.orgId, approval, deps);
  await deps.auditLog.record(actor.orgId, { actorId: actor.userId, action: "approval.rejected", targetType: "site_change", targetId: approval.change_id, payload: {} });
  return { handled: true };
}

export async function editAndApproveOwnerChange(session: OwnerSession, approvalId: string, proposedValue: string, deps: OwnerActionDeps): Promise<{ handled: boolean; reason?: string }> {
  const actor = requireOwnerAdmin(session);
  const approval = await deps.approvals.get(actor.orgId, approvalId);
  if (!approval || approval.status !== "pending" || !approval.change_id) return { handled: false, reason: "This approval was already handled or no longer exists." };
  const value = proposedValue.trim();
  if (!value || value.length > 155) throw new Error("Enter a value between 1 and 155 characters.");
  const change = await deps.changes.get(actor.orgId, approval.change_id);
  if (!change || change.site_id !== approval.site_id) return { handled: false, reason: "The change does not belong to this organization." };
  if (change.platform_change_id) return { handled: false, reason: "Edit the proposal before it is staged on the platform." };
  await deps.changes.update(actor.orgId, change.id, { after_value: value });
  return approveOwnerChange(session, approvalId, deps);
}

export async function undoOwnerChange(session: OwnerSession, changeId: string, deps: OwnerActionDeps): Promise<{ reverted: boolean; reason?: string }> {
  const actor = requireOwnerAdmin(session);
  const change = await deps.changes.get(actor.orgId, changeId);
  if (!change) return { reverted: false, reason: "Change not found." };
  const { connector } = await deps.loadSite(actor.orgId, change.site_id);
  return revertChange(connector, deps.changeLog, deps.auditLog, changeId, actor.orgId);
}

export async function saveOwnerSiteSettings(session: OwnerSession, siteId: string, form: {
  autonomy: string; protectedPaths: string[]; topicsToAvoid: string[]; brandVoiceNotes: string; weeklyChangeCap: number; dryRun: boolean; killSwitch: boolean; businessProfile: unknown;
  ga4PropertyId?: string; ga4KeyEvents?: string[];
}, deps: OwnerActionDeps): Promise<{ saved: boolean; reason?: string }> {
  const actor = requireOwnerAdmin(session);
  const { context } = await deps.loadSite(actor.orgId, siteId);
  const planLimit = context.plan.limits.changes_per_week ?? context.settings.weeklyChangeCap;
  if (!(["approve_all", "auto_low", "auto_all_auto"] as string[]).includes(form.autonomy)) throw new Error("Choose a valid autonomy setting.");
  if (!Number.isInteger(form.weeklyChangeCap) || form.weeklyChangeCap < 0 || form.weeklyChangeCap > planLimit) throw new Error(`Weekly change cap must be between 0 and ${planLimit}.`);
  const current = context.site.settings && typeof context.site.settings === "object" ? context.site.settings : {};
  const businessProfile = parseBusinessProfile(form.businessProfile, context.site.url);
  const ga4PropertyId = (form.ga4PropertyId ?? "").trim();
  const ga4KeyEvents = [...new Set(form.ga4KeyEvents ?? [])].map((event) => event.trim()).filter(Boolean);
  if (ga4PropertyId && !/^\d{4,20}$/.test(ga4PropertyId)) throw new Error("Enter a valid GA4 property ID (digits only).");
  if (ga4KeyEvents.length > 3 || ga4KeyEvents.some((event) => !/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(event))) throw new Error("Choose up to three valid GA4 key events.");
  const next = {
    ...current,
    ...businessProfile,
    ga4_property_id: ga4PropertyId,
    ga4_key_events: ga4KeyEvents,
    autonomy: form.autonomy,
    protected_paths: form.protectedPaths.map((path) => path.trim()).filter(Boolean).slice(0, 200),
    topics_to_avoid: form.topicsToAvoid.map((topic) => topic.trim()).filter(Boolean).slice(0, 100),
    brand_voice_notes: form.brandVoiceNotes.trim().slice(0, 4000),
    weekly_change_cap: form.weeklyChangeCap,
    dry_run: form.dryRun,
    kill_switch: form.killSwitch,
  };
  const updated = await deps.sites.updateSettings(actor.orgId, siteId, next);
  if (!updated) return { saved: false, reason: "Site not found for this organization." };
  await deps.auditLog.record(actor.orgId, { actorId: actor.userId, action: "site.settings_updated", targetType: "site", targetId: siteId, payload: { changedFields: ["autonomy", "protected_paths", "topics_to_avoid", "brand_voice_notes", "weekly_change_cap", "dry_run", "kill_switch", "business_description", "services", "locations", "important_pages", "competitors", "tracked_questions"] } });
  return { saved: true };
}
