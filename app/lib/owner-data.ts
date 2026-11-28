import { createServiceClient } from "./db/client";
import { createRepositories } from "./db/repos";
import type { ApprovalRow, SiteChangeRow, SiteRow } from "./db/types";
import { formatGa4OutcomeLines } from "./report/ga4";

export function newestFirst<T extends { created_at: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function weekStart(date = new Date()): string {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const daysSinceMonday = (start.getUTCDay() + 6) % 7;
  start.setUTCDate(start.getUTCDate() - daysSinceMonday);
  return start.toISOString();
}

export type OwnerDashboardData = {
  siteCount: number;
  healthScore: number | null;
  latestRunAt: string | null;
  appliedThisWeek: number;
  waitingThisWeek: number;
  previewsThisWeek: number;
  latestReport: string | null;
  pendingApprovals: number;
  alerts: Array<{ id: string; message: string; severity: string; created_at: string }>;
  recentChanges: SiteChangeRow[];
  maturedOutcomes: string[];
};

export async function getOwnerDashboard(orgId: string, database = createServiceClient()): Promise<OwnerDashboardData> {
  const empty: OwnerDashboardData = { siteCount: 0, healthScore: null, latestRunAt: null, appliedThisWeek: 0, waitingThisWeek: 0, previewsThisWeek: 0, latestReport: null, pendingApprovals: 0, alerts: [], recentChanges: [], maturedOutcomes: [] };
  if (!database) return empty;
  const repos = createRepositories(database);
  const [sites, runs, changes, reports, approvals, alerts, outcomes] = await Promise.all([
    repos.sites.list(orgId), repos.runs.list(orgId, { limit: 100 }), repos.changes.list(orgId, { limit: 200 }),
    repos.reports.list(orgId, { limit: 20 }), repos.approvals.list(orgId, { limit: 200 }), repos.alerts.list(orgId, { limit: 20 }),
    database.from("outcomes").select("change_id,before_value,after_value,ga4_before_values,ga4_after_values,ga4_event_names")
      .eq("org_id", orgId).not("verdict", "is", null).not("measured_at", "is", null).order("measured_at", { ascending: false }).limit(5),
  ]);
  const latestRun = newestFirst(runs)[0];
  const runPayload = latestRun?.payload ?? {};
  const observation = runPayload.observation as { siteSummary?: { rubricScore?: number | null }; rubricScore?: number | null } | undefined;
  const score = observation?.siteSummary?.rubricScore ?? observation?.rubricScore ?? null;
  const currentWeek = weekStart();
  const weeklyChanges = changes.filter((row) => row.created_at >= currentWeek);
  const reportRow = newestFirst(reports)[0];
  const reportText = typeof reportRow?.payload.report === "string" ? reportRow.payload.report
    : typeof runPayload.report === "string" ? runPayload.report : null;
  const outcomeRows = outcomes.data ?? [];
  const outcomeChanges = await Promise.all(outcomeRows.map((row) => row.change_id ? repos.changes.get(orgId, row.change_id) : null));
  const maturedOutcomes = formatGa4OutcomeLines({ outcomes: outcomeRows.flatMap((row, index) => {
    const change = outcomeChanges[index];
    if (!change || !Array.isArray(row.ga4_event_names) || row.ga4_event_names.length === 0) return [];
    return [{ targetUrl: change.target_url, field: change.field, beforeClicks: row.before_value === null ? null : Number(row.before_value),
      afterClicks: row.after_value === null ? null : Number(row.after_value), events: row.ga4_event_names,
      beforeEvents: row.ga4_before_values as Record<string, number> | null, afterEvents: row.ga4_after_values as Record<string, number> | null }];
  }) });
  return {
    siteCount: sites.length,
    healthScore: typeof score === "number" ? score : null,
    latestRunAt: latestRun?.created_at ?? null,
    appliedThisWeek: weeklyChanges.filter((row) => row.status === "applied").length,
    waitingThisWeek: weeklyChanges.filter((row) => row.status === "draft" || row.status === "pending").length,
    previewsThisWeek: weeklyChanges.filter((row) => row.status === "preview").length,
    latestReport: reportText,
    pendingApprovals: approvals.filter((row) => row.status === "pending").length,
    alerts: newestFirst(alerts).slice(0, 5).map((row) => ({ id: row.id, message: row.message, severity: row.severity, created_at: row.created_at })),
    recentChanges: newestFirst(changes).slice(0, 8),
    maturedOutcomes,
  };
}

export async function getApprovalInbox(orgId: string, database = createServiceClient()): Promise<Array<{ approval: ApprovalRow; change: SiteChangeRow | null }>> {
  if (!database) return [];
  const repos = createRepositories(database);
  const approvals = newestFirst((await repos.approvals.list(orgId, { limit: 100 })).filter((row) => row.status === "pending"));
  return Promise.all(approvals.map(async (approval) => ({
    approval,
    change: approval.change_id ? await repos.changes.get(orgId, approval.change_id) : null,
  })));
}

export async function getOwnerChanges(orgId: string, database = createServiceClient()): Promise<SiteChangeRow[]> {
  if (!database) return [];
  return newestFirst(await createRepositories(database).changes.list(orgId, { limit: 200 }));
}

export async function getOwnerSites(orgId: string, database = createServiceClient()): Promise<SiteRow[]> {
  if (!database) return [];
  return (await createRepositories(database).sites.list(orgId)).sort((a, b) => a.created_at.localeCompare(b.created_at));
}
