import type { EmailMessage } from "./types";

export function weeklyReportEmail(to: string, reportBody: string, reportUrl?: string): EmailMessage {
  const subject = "Your Rankra weekly report";
  const text = `Hi,\n\n${reportBody}\n\n— Rankra`;
  const linkText = reportUrl ? `\n\nOpen report: ${reportUrl}` : "";
  const html = `<main style="font:16px/1.5 Arial,sans-serif;max-width:640px;margin:auto;padding:16px"><p>Hi,</p><pre style="white-space:pre-wrap;font:inherit">${escapeHtml(reportBody)}</pre>${reportUrl ? `<p><a href="${escapeHtml(reportUrl)}">Open report in Rankra</a></p>` : ""}<p>— Rankra</p></main>`;
  return { to, subject, text: `${text}${linkText}`, html };
}

export function approvalRequestEmail(to: string, title: string, reason: string, actions?: { approve: string; reject: string }): EmailMessage {
  const subject = `Approval needed: ${title}`;
  const text = `Rankra drafted a change that needs your OK.\n\n${title}\n${reason}\n\nOpen Approvals in Rankra to review.`;
  const actionText = actions ? `\nApprove: ${actions.approve}\nReject: ${actions.reject}` : "";
  const html = `<main style="font:16px/1.5 Arial,sans-serif;max-width:640px;margin:auto;padding:16px"><p>Rankra drafted a change that needs your OK.</p><p><strong>${escapeHtml(title)}</strong><br/>${escapeHtml(reason)}</p>${actions ? `<p><a href="${escapeHtml(actions.approve)}">Approve</a> &nbsp; <a href="${escapeHtml(actions.reject)}">Reject</a></p>` : `<p>Open Approvals in Rankra to review.</p>`}</main>`;
  return { to, subject, text: `${text}${actionText}`, html };
}

export function alertEmail(to: string, message: string): EmailMessage {
  const subject = "Rankra site alert";
  return { to, subject, text: message, html: `<p>${escapeHtml(message)}</p>` };
}

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
