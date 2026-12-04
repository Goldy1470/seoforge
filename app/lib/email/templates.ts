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

export type ApprovalEmailItem = { title: string; reason: string; approve?: string; reject?: string };

export function approvalRequestEmail(to: string, title: string, reason: string, actions?: { approve: string; reject: string }, options: { siteName?: string; preferencesUrl?: string; approvalsUrl?: string; items?: ApprovalEmailItem[] } = {}): EmailMessage {
  const site = options.siteName ?? "your site";
  const items: ApprovalEmailItem[] = options.items ?? [{ title, reason, ...(actions ? { approve: actions.approve, reject: actions.reject } : {}) }];
  const count = items.length;
  const subject = `${count === 1 ? "1 change needs" : `${count} changes need`} your OK on ${site}`;
  const inbox = options.approvalsUrl;
  const textItems = items
    .map((item) => {
      const links = item.approve && item.reject ? `\nApprove: ${item.approve}\nReject: ${item.reject}` : "";
      return `\n${item.title}\n${item.reason}${links}`;
    })
    .join("\n");
  const text = `Rankra drafted ${count} change${count === 1 ? "" : "s"} for ${site} that need${count === 1 ? "s" : ""} your OK. Nothing goes live until you approve it.\n${textItems}${inbox ? `\n\nReview them all in Rankra: ${inbox}` : ""}${options.preferencesUrl ? `\n\nNotification preferences: ${options.preferencesUrl}` : ""}`;
  const htmlItems = items
    .map((item) => {
      const links = item.approve && item.reject
        ? `<p><a href="${escapeHtml(item.approve)}">Approve</a> &nbsp; <a href="${escapeHtml(item.reject)}">Reject</a></p>`
        : "";
      return `<section><p><strong>${escapeHtml(item.title)}</strong><br/>${escapeHtml(item.reason)}</p>${links}</section>`;
    })
    .join("");
  const html = `<main style="font:16px/1.5 Arial,sans-serif;max-width:640px;margin:auto;padding:16px"><p>Rankra drafted ${count} change${count === 1 ? "" : "s"} for ${escapeHtml(site)} that need${count === 1 ? "s" : ""} your OK. Nothing goes live until you approve it.</p>${htmlItems}${inbox ? `<p><a href="${escapeHtml(inbox)}">Review them all in Rankra</a></p>` : ""}${options.preferencesUrl ? `<p><a href="${escapeHtml(options.preferencesUrl)}">Manage notification preferences</a></p>` : ""}</main>`;
  return { to, subject, text, html };
}

export function alertEmail(to: string, message: string, options: { siteName?: string; preferencesUrl?: string } = {}): EmailMessage {
  const subject = `Critical alert for ${options.siteName ?? "your site"}`;
  return { to, subject, text: `${message}${options.preferencesUrl ? `\n\nNotification preferences: ${options.preferencesUrl}` : ""}`, html: `<p>${escapeHtml(message)}</p>${options.preferencesUrl ? `<p><a href="${escapeHtml(options.preferencesUrl)}">Manage notification preferences</a></p>` : ""}` };
}

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
