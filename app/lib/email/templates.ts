import type { EmailMessage } from "./types";

export function weeklyReportEmail(to: string, reportBody: string, reportUrl?: string, options: { siteName?: string; preferencesUrl?: string; feedbackUrl?: string } = {}): EmailMessage {
  const site = options.siteName ?? "your site";
  const subject = `Weekly report for ${site}`;
  const feedback = options.feedbackUrl ?? reportUrl ?? "";
  const yesUrl = feedback ? `${feedback}${feedback.includes("?") ? "&" : "?"}value=yes` : "";
  const noUrl = feedback ? `${feedback}${feedback.includes("?") ? "&" : "?"}value=no` : "";
  const text = `Hi,\n\n${reportBody}\n\nWas this week's work useful?\nYes: ${yesUrl}\nNo: ${noUrl}\n\n${options.preferencesUrl ? `Notification preferences: ${options.preferencesUrl}\n\n` : ""}— Rankra`;
  const linkText = reportUrl ? `\n\nOpen report: ${reportUrl}` : "";
  const html = `<main style="font:16px/1.5 Arial,sans-serif;max-width:640px;margin:auto;padding:16px"><p>Hi,</p><pre style="white-space:pre-wrap;font:inherit">${escapeHtml(reportBody)}</pre>${reportUrl ? `<p><a href="${escapeHtml(reportUrl)}">Open report in Rankra</a></p>` : ""}<p>Was this week's work useful? <a href="${escapeHtml(yesUrl)}">Yes</a> · <a href="${escapeHtml(noUrl)}">No</a></p>${options.preferencesUrl ? `<p><a href="${escapeHtml(options.preferencesUrl)}">Manage notification preferences</a></p>` : ""}<p>— Rankra</p></main>`;
  return { to, subject, text: `${text}${linkText}`, html };
}

export function approvalRequestEmail(to: string, title: string, reason: string, actions?: { approve: string; reject: string }, options: { siteName?: string; preferencesUrl?: string; items?: { title: string; reason: string; approve: string; reject: string }[] } = {}): EmailMessage {
  const subject = `Approval needed for ${options.siteName ?? "your site"}`;
  const text = `Rankra drafted a change that needs your OK.\n\n${title}\n${reason}\n\nOpen Approvals in Rankra to review.`;
  const items = options.items ?? [{ title, reason, approve: actions?.approve ?? "", reject: actions?.reject ?? "" }];
  const actionText = items.map((item) => `\n${item.title}\n${item.reason}\nApprove: ${item.approve}\nReject: ${item.reject}`).join("\n");
  const html = `<main style="font:16px/1.5 Arial,sans-serif;max-width:640px;margin:auto;padding:16px"><p>Rankra drafted ${items.length} change${items.length === 1 ? "" : "s"} for ${escapeHtml(options.siteName ?? "your site")} that need your review.</p>${items.map((item) => `<section><p><strong>${escapeHtml(item.title)}</strong><br/>${escapeHtml(item.reason)}</p><p><a href="${escapeHtml(item.approve)}">Approve</a> &nbsp; <a href="${escapeHtml(item.reject)}">Reject</a></p></section>`).join("")}${options.preferencesUrl ? `<p><a href="${escapeHtml(options.preferencesUrl)}">Manage notification preferences</a></p>` : ""}</main>`;
  return { to, subject, text: `${text}${actionText}${options.preferencesUrl ? `\n\nNotification preferences: ${options.preferencesUrl}` : ""}`, html };
}

export function alertEmail(to: string, message: string, options: { siteName?: string; preferencesUrl?: string } = {}): EmailMessage {
  const subject = `Critical alert for ${options.siteName ?? "your site"}`;
  return { to, subject, text: `${message}${options.preferencesUrl ? `\n\nNotification preferences: ${options.preferencesUrl}` : ""}`, html: `<p>${escapeHtml(message)}</p>${options.preferencesUrl ? `<p><a href="${escapeHtml(options.preferencesUrl)}">Manage notification preferences</a></p>` : ""}` };
}

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
