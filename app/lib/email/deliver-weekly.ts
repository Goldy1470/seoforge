import type { WeeklyReportSnapshot } from "./weekly-report";
import type { Mailer } from "./types";

export type ReportRecord = { id: string; payload: Record<string, unknown> };

export type WeeklyDeliveryDeps = {
  reports: {
    get(orgId: string, id: string): Promise<ReportRecord | null>;
    update(orgId: string, id: string, patch: { payload: Record<string, unknown> }): Promise<unknown>;
  };
  /** null when email isn't configured (no RESEND_API_KEY / EMAIL_FROM). */
  mailer: Mailer | null;
  recipients: (orgId: string) => Promise<string[]>;
  appUrl: string;
  now?: () => Date;
};

export type WeeklyDeliveryResult =
  | { status: "sent"; recipients: number }
  | { status: "already_sent" }
  | { status: "skipped"; reason: "email_not_configured" | "no_recipients" | "report_missing" }
  | { status: "failed"; reason: string };

/**
 * Emails a saved weekly report to the organisation's admins, once.
 * Never throws: the report is already saved, so a mail problem must not fail
 * or retry the whole agent run. The outcome is recorded on the report.
 */
export async function deliverWeeklyReport(
  input: { orgId: string; reportId: string; snapshot: WeeklyReportSnapshot },
  deps: WeeklyDeliveryDeps,
): Promise<WeeklyDeliveryResult> {
  const now = deps.now ?? (() => new Date());
  const record = await deps.reports.get(input.orgId, input.reportId);
  if (!record) return { status: "skipped", reason: "report_missing" };
  if (typeof record.payload.emailedAt === "string") return { status: "already_sent" };

  const mark = async (email: Record<string, unknown>) => {
    await deps.reports.update(input.orgId, input.reportId, { payload: { ...record.payload, ...email } });
  };

  if (!deps.mailer) {
    await mark({ emailStatus: "email_not_configured" });
    return { status: "skipped", reason: "email_not_configured" };
  }

  let to: string[];
  try {
    to = await deps.recipients(input.orgId);
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Could not load recipients";
    await mark({ emailStatus: "failed", emailError: reason.slice(0, 300) });
    return { status: "failed", reason };
  }
  if (!to.length) {
    await mark({ emailStatus: "no_recipients" });
    return { status: "skipped", reason: "no_recipients" };
  }

  const reportUrl = new URL("/reports", deps.appUrl).toString();
  const preferencesUrl = new URL("/notifications", deps.appUrl).toString();
  const feedbackUrl = new URL(`/api/reports/feedback?reportId=${encodeURIComponent(input.reportId)}`, deps.appUrl).toString();
  const html = `${input.snapshot.html}<p style="font:16px/1.5 Arial,sans-serif;max-width:640px;margin:0 auto;padding:0 16px 24px"><a href="${reportUrl}">Open this report in Rankra</a> to review your site.</p><p style="font:16px/1.5 Arial,sans-serif;max-width:640px;margin:0 auto;padding:0 16px 24px">Was this week's work useful? <a href="${feedbackUrl}&value=yes">Yes</a> · <a href="${feedbackUrl}&value=no">No</a></p><p style="font:14px/1.5 Arial,sans-serif;max-width:640px;margin:0 auto;padding:0 16px 24px"><a href="${preferencesUrl}">Manage notification preferences</a></p>`;
  const text = `${input.snapshot.text}\n\nOpen this report in Rankra: ${reportUrl}\n\nWas this week's work useful?\nYes: ${feedbackUrl}&value=yes\nNo: ${feedbackUrl}&value=no\n\nManage notification preferences: ${preferencesUrl}`;

  const failures: string[] = [];
  let sent = 0;
  const emailIds: string[] = [];
  for (const address of to) {
    try {
      const receipt = await deps.mailer.send({ to: address, subject: input.snapshot.title, text, html });
      emailIds.push(receipt.id);
      sent += 1;
    } catch (err) {
      failures.push(err instanceof Error ? err.message : "send failed");
    }
  }

  if (sent === 0) {
    await mark({ emailStatus: "failed", emailError: failures[0]?.slice(0, 300) ?? "send failed" });
    return { status: "failed", reason: failures[0] ?? "send failed" };
  }
  await mark({
    emailStatus: failures.length ? "partially_sent" : "sent",
    emailedAt: now().toISOString(),
    emailRecipients: sent,
    emailIds,
  });
  return { status: "sent", recipients: sent };
}
