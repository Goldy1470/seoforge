import type { Mailer } from "./types";
import { approvalRequestEmail, type ApprovalEmailItem } from "./templates";
import { createEmailActionUrl } from "./action-link";
import { getNotificationPreference } from "./preferences";
import type { SupabaseClient } from "@supabase/supabase-js";

export type ApprovalDraftEmail = { approvalId: string; title: string; reason: string };

/** Signing secrets shorter than this are treated as missing: links are left out rather than weakly signed. */
const MIN_SECRET_LENGTH = 32;

export async function deliverApprovalBatch(input: { orgId: string; siteId: string; runId: string; siteName: string; drafts: ApprovalDraftEmail[] }, deps: {
  db: SupabaseClient; mailer: Mailer | null; admins: () => Promise<{ userId: string; email: string }[]>; appUrl: string; signingSecret: string; now?: () => Date;
}): Promise<{ status: "sent" | "already_sent" | "skipped" | "failed"; recipients?: number; links?: boolean }> {
  if (!input.drafts.length) return { status: "skipped" };
  const { data: run, error: readError } = await deps.db.from("agent_runs").select("payload").eq("org_id", input.orgId).eq("site_id", input.siteId).eq("id", input.runId).maybeSingle();
  if (readError || !run) return { status: "failed" };
  const payload = run.payload && typeof run.payload === "object" ? run.payload as Record<string, unknown> : {};
  const delivery = payload.approvalEmailDelivery as { sentAt?: string; sentUserIds?: string[] } | undefined;
  const mark = async (value: Record<string, unknown>) => {
    const { error } = await deps.db.from("agent_runs").update({ payload: { ...payload, approvalEmailDelivery: value } })
      .eq("org_id", input.orgId).eq("site_id", input.siteId).eq("id", input.runId);
    if (error) throw new Error("Could not record approval email delivery status");
  };
  const sentUserIds = new Set(delivery?.sentUserIds ?? []);
  if (delivery?.sentAt) return { status: "already_sent" };
  if (!deps.mailer) { await mark({ status: "email_not_configured" }); return { status: "skipped" }; }

  // Without a usable signing secret, still tell the owner; they review in the app instead of one-click links.
  const canSign = deps.signingSecret.length >= MIN_SECRET_LENGTH;
  const approvalsUrl = new URL("/approvals", deps.appUrl).toString();
  const preferencesUrl = new URL("/notifications", deps.appUrl).toString();
  try {
    const admins = await deps.admins();
    let sent = 0;
    for (const admin of admins) {
      if (sentUserIds.has(admin.userId)) continue;
      const preference = await getNotificationPreference(deps.db, input.orgId, admin.userId);
      if (!preference.approval_email_enabled) continue;
      const items: ApprovalEmailItem[] = input.drafts.map((draft) => {
        if (!canSign) return { title: draft.title, reason: draft.reason };
        const iat = Math.floor((deps.now?.() ?? new Date()).getTime() / 1000);
        const base = { orgId: input.orgId, siteId: input.siteId, targetId: draft.approvalId, iat, exp: iat + 24 * 60 * 60 };
        return { title: draft.title, reason: draft.reason,
          approve: createEmailActionUrl({ ...base, action: "approve" }, deps.signingSecret, deps.appUrl),
          reject: createEmailActionUrl({ ...base, action: "reject" }, deps.signingSecret, deps.appUrl) };
      });
      const message = approvalRequestEmail(admin.email, items[0]?.title ?? "Review site updates", items[0]?.reason ?? "", undefined,
        { siteName: input.siteName, preferencesUrl, approvalsUrl, items });
      await deps.mailer.send(message);
      sent += 1;
      sentUserIds.add(admin.userId);
      await mark({ status: "sending", sentUserIds: [...sentUserIds] });
    }
    await mark({ status: sent ? "sent" : "no_recipients_or_disabled", sentAt: sent ? (deps.now?.() ?? new Date()).toISOString() : undefined, sentUserIds: [...sentUserIds], recipientCount: sentUserIds.size, links: canSign });
    return sent ? { status: "sent", recipients: sent, links: canSign } : { status: "skipped", recipients: 0 };
  } catch (error) {
    try { await mark({ status: "failed", sentUserIds: [...sentUserIds], error: (error instanceof Error ? error.message : "Email delivery failed").slice(0, 200) }); } catch { /* preserve the original job outcome */ }
    return { status: "failed" };
  }
}
