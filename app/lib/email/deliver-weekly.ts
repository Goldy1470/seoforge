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
  const html = `${input.snapshot.html}<p style="font:16px/1.5 Arial,sans-serif;max-width:640px;margin:0 auto;padding:0 16px 24px"><a href="${reportUrl}">Open this report in Rankra</a> to approve drafts or undo a change.</p>`;
  const text = `${input.snapshot.text}\n\nOpen this report in Rankra to approve drafts or undo a change: ${reportUrl}`;

  const failures: string[] = [];
  let sent = 0;
  for (const address of to) {
    try {
      await deps.mailer.send({ to: address, subject: input.snapshot.title, text, html });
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
  });
  return { status: "sent", recipients: sent };
}
