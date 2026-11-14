import type { EmailMessage } from "./types";

export function weeklyReportEmail(to: string, reportBody: string): EmailMessage {
  const subject = "Your Rankra weekly report";
  const text = `Hi,\n\n${reportBody}\n\n— Rankra`;
  const html = `<p>Hi,</p><pre style="white-space:pre-wrap;font-family:sans-serif">${escapeHtml(reportBody)}</pre><p>— Rankra</p>`;
  return { to, subject, text, html };
}

export function approvalRequestEmail(to: string, title: string, reason: string): EmailMessage {
  const subject = `Approval needed: ${title}`;
  const text = `Rankra drafted a change that needs your OK.\n\n${title}\n${reason}\n\nOpen Approvals in Rankra to review.`;
  const html = `<p>Rankra drafted a change that needs your OK.</p><p><strong>${escapeHtml(title)}</strong><br/>${escapeHtml(reason)}</p>`;
  return { to, subject, text, html };
}

export function alertEmail(to: string, message: string): EmailMessage {
  const subject = "Rankra site alert";
  return { to, subject, text: message, html: `<p>${escapeHtml(message)}</p>` };
}

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
