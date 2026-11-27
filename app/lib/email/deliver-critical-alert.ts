import type { SupabaseClient } from "@supabase/supabase-js";
import type { Mailer } from "./types";
import { alertEmail } from "./templates";

/** Critical alerts bypass user opt-outs; their delivery status is kept on the tenant-scoped alert row. */
export async function deliverCriticalAlert(input: { orgId: string; siteId: string; alertId: string; siteName: string; message: string }, deps: {
  db: SupabaseClient; mailer: Mailer | null; recipients: (orgId: string) => Promise<string[]>; appUrl: string; now?: () => Date;
}) {
  try {
    const { data: alert, error } = await deps.db.from("alerts").select("payload").eq("org_id", input.orgId).eq("site_id", input.siteId).eq("id", input.alertId).maybeSingle();
    if (error || !alert) return { status: "failed" as const };
    const payload = alert.payload && typeof alert.payload === "object" ? alert.payload as Record<string, unknown> : {};
    if (typeof payload.emailSentAt === "string") return { status: "already_sent" as const };
    const save = async (patch: Record<string, unknown>) => {
      const { error: updateError } = await deps.db.from("alerts").update({ payload: { ...payload, ...patch } })
        .eq("org_id", input.orgId).eq("site_id", input.siteId).eq("id", input.alertId);
      if (updateError) throw new Error("Could not record critical alert email status");
    };
    if (!deps.mailer) { await save({ emailStatus: "email_not_configured" }); return { status: "skipped" as const }; }
    const recipients = await deps.recipients(input.orgId);
    let sent = 0;
    const preferencesUrl = new URL("/notifications", deps.appUrl).toString();
    for (const to of recipients) { await deps.mailer.send(alertEmail(to, input.message, { siteName: input.siteName, preferencesUrl })); sent += 1; }
    await save({ emailStatus: sent ? "sent" : "no_recipients", ...(sent ? { emailSentAt: (deps.now?.() ?? new Date()).toISOString() } : {}), emailRecipients: sent });
    return { status: sent ? "sent" as const : "skipped" as const, recipients: sent };
  } catch (error) {
    return { status: "failed" as const, reason: error instanceof Error ? error.message : "Email delivery failed" };
  }
}
