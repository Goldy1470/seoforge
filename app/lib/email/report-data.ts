import { createRepositories } from "../db/repos";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildWeeklyReportSnapshot } from "./weekly-report";
import { CITATION_ANSWER_LABEL } from "../citations/anthropic-answer";

export async function createAndSaveWeeklyReport(input: { db: SupabaseClient; orgId: string; siteId: string; siteName: string; gscConnected: boolean; ga4Line?: string; runId?: string }) {
  const repos = createRepositories(input.db);
  if (input.runId) {
    const existing = (await repos.reports.list(input.orgId, { siteId: input.siteId, limit: 100 })).find((row) => row.kind === "weekly" && row.payload.runId === input.runId);
    if (existing) return { snapshot: existing.payload, reportId: existing.id };
  }
  const [changes, approvals, alerts, outcomes] = await Promise.all([
    repos.changes.list(input.orgId, { siteId: input.siteId, limit: 100 }),
    repos.approvals.list(input.orgId, { siteId: input.siteId, limit: 100 }),
    repos.alerts.list(input.orgId, { siteId: input.siteId, limit: 50 }),
    repos.outcomes.list(input.orgId, { siteId: input.siteId, limit: 200 }),
  ]);
  const reportWindow = new Date(); reportWindow.setUTCDate(reportWindow.getUTCDate() - 7);
  const { data: citationRows } = await input.db.from("ai_citation_checks").select("result")
    .eq("org_id", input.orgId).eq("site_id", input.siteId).gte("created_at", reportWindow.toISOString()).limit(500);
  const apiChecks = (citationRows ?? []).flatMap((row) => {
    const result = row.result && typeof row.result === "object" ? row.result as Record<string, unknown> : {};
    return result.platform === "api_answer" ? [result] : [];
  });
  const mentions = apiChecks.filter((row) => Number(row.ownDomainCount ?? 0) > 0).length;
  const apiCitationSummary = apiChecks.length
    ? `${CITATION_ANSWER_LABEL}. Rankra checked ${apiChecks.length} buying question${apiChecks.length === 1 ? "" : "s"}; your site appeared in ${mentions}.`
    : `${CITATION_ANSWER_LABEL}. No API answer checks were recorded this week.`;
  const siteChanges = changes.filter((row) => (row.status === "applied" || row.status === "reverted") && row.created_at >= reportWindow.toISOString());
  const pending = approvals.filter((row) => row.status === "pending");
  const snapshot = buildWeeklyReportSnapshot({
    siteName: input.siteName,
    changes: siteChanges.map((row) => ({ field: row.field, targetUrl: row.target_url, status: row.status })),
    matured: outcomes.filter((row) => Boolean(row.verdict) && row.verdict !== "not_measurable").map((row) => ({ metric: row.metric, verdict: row.verdict!, targetUrl: changes.find((c) => c.id === row.change_id)?.target_url })),
    pending: pending.map((row) => ({ title: `Approval ${row.id.slice(0, 8)}`, url: `/approvals` })),
    alerts: alerts.filter((row) => row.severity !== "resolved").map((row) => ({ message: row.message, severity: row.severity })),
    gscConnected: input.gscConnected,
    apiCitationSummary,
    ...(input.ga4Line ? { ga4Line: input.ga4Line } : {}),
  });
  const saved = await repos.reports.insert(input.orgId, { site_id: input.siteId, kind: "weekly", payload: { ...snapshot, ...(input.runId ? { runId: input.runId } : {}) } });
  return { snapshot, reportId: saved.id };
}
