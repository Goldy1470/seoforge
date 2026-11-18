export type WeeklyReportInput = {
  siteName: string;
  changes: { field: string; targetUrl: string; status: string }[];
  matured: { metric: string; verdict: string; targetUrl?: string }[];
  pending: { title: string; url: string }[];
  alerts: { message: string; severity: string }[];
  gscConnected: boolean;
};
export type WeeklyReportSnapshot = { title: string; text: string; html: string; generatedAt: string };
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function buildWeeklyReportSnapshot(input: WeeklyReportInput, now = new Date()): WeeklyReportSnapshot {
  const changed = input.changes.length ? input.changes.map((c) => `• ${c.field} on ${c.targetUrl} (${c.status})`) : ["• No site changes this week."];
  const moved = !input.gscConnected ? ["• Search Console is not connected, so page movement could not be measured."]
    : input.matured.length ? input.matured.map((m) => `• ${m.metric}: ${m.verdict}${m.targetUrl ? ` on ${m.targetUrl}` : ""} (movement, not proof Rankra caused it).`)
      : ["• No measurements have completed their reporting window yet."];
  const needs = input.pending.length ? input.pending.map((p) => `• ${p.title}: ${p.url}`) : ["• Nothing needs your approval."];
  const alerts = input.alerts.length ? input.alerts.map((a) => `• ${a.severity}: ${a.message}`) : ["• No active alerts."];
  const sections = [[`Weekly report for ${input.siteName}`, ...changed], ["What moved", ...moved], ["What needs you", ...needs], ["Alerts", ...alerts]];
  const text = sections.map((s) => s.join("\n")).join("\n\n");
  const html = `<main style="font:16px/1.5 Arial,sans-serif;max-width:640px;margin:auto;padding:16px"><h1>${esc(input.siteName)} weekly report</h1>${sections.slice(1).map((s) => `<section style="margin:20px 0"><h2>${esc(s[0]!)}</h2><ul>${s.slice(1).map((line) => `<li>${esc(line.replace(/^•\s*/, ""))}</li>`).join("")}</ul></section>`).join("")}</main>`;
  return { title: `Weekly report for ${input.siteName}`, text, html, generatedAt: now.toISOString() };
}
