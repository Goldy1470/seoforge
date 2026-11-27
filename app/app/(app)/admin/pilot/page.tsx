import { auth } from "@clerk/nextjs/server";
import { notFound } from "next/navigation";
import { createServiceClient } from "@/lib/db/client";
import { EXPERIMENTS } from "@/lib/experiments";
import { canViewPilotAdmin } from "@/lib/analytics/internal-admin";
import { experimentCompletionRate } from "@/lib/analytics/pilot-metrics";

const dollars = (micro: number) => `$${(micro / 1_000_000).toFixed(2)}`;
export const instant = false;

export default async function PilotAdminPage() {
  const { userId } = await auth();
  if (!canViewPilotAdmin(userId, process.env.RANKRA_INTERNAL_ADMIN_USER_IDS)) notFound();
  const db = createServiceClient();
  if (!db) return <p>Internal pilot data is unavailable.</p>;
  const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
  const from = monthStart.toISOString();
  const [orgRows, sites, subscriptions, events, approvals, changes, runs, costs, llm, experiments] = await Promise.all([
    db.from("orgs").select("id"), db.from("sites").select("id,org_id,url,status"), db.from("subscriptions").select("org_id,plan_id,status"),
    db.from("product_events").select("org_id,event_name,occurred_at,site_id,properties").order("occurred_at").limit(20_000),
    db.from("approvals").select("org_id,status,created_at").in("status", ["approved", "rejected"]),
    db.from("site_changes").select("org_id,site_id,status,created_at").gte("created_at", from),
    db.from("agent_runs").select("org_id,site_id,status,created_at").gte("created_at", from),
    db.from("provider_costs").select("org_id,site_id,cost_micro").gte("created_at", from),
    db.from("llm_usage").select("org_id,site_id,cost_micro").gte("created_at", from),
    db.from("experiment_events").select("variant,event,visitor_id").eq("experiment", "audit_paywall").limit(20_000),
  ]);
  if ([orgRows, sites, subscriptions, events, approvals, changes, runs, costs, llm, experiments].some((r) => r.error)) return <p>Pilot metrics could not be loaded. Check the admin database connection.</p>;
  const siteRows = sites.data ?? [];
  const orgIds = (orgRows.data ?? []).map((row) => row.id);
  const eventRows = events.data ?? [];
  const orgs = orgIds.map((orgId) => {
    const first = eventRows.filter((e) => e.org_id === orgId && ["signed_up", "first_preview_ready"].includes(e.event_name));
    const signup = first.find((e) => e.event_name === "signed_up")?.occurred_at;
    const preview = first.find((e) => e.event_name === "first_preview_ready")?.occurred_at;
    const orgApprovals = (approvals.data ?? []).filter((r) => r.org_id === orgId);
    const decisions = orgApprovals.length; const approved = orgApprovals.filter((r) => r.status === "approved").length;
    const orgChanges = (changes.data ?? []).filter((r) => r.org_id === orgId);
    const reverted = orgChanges.filter((r) => r.status === "reverted").length;
    const orgRuns = (runs.data ?? []).filter((r) => r.org_id === orgId);
    const orgSites = siteRows.filter((r) => r.org_id === orgId);
    return { orgId, sites: orgSites, plan: (subscriptions.data ?? []).find((r) => r.org_id === orgId),
      minutesToPreview: signup && preview ? Math.max(0, Math.round((Date.parse(preview) - Date.parse(signup)) / 60_000)) : null,
      approvalRate: decisions ? `${Math.round(100 * approved / decisions)}%` : "—", undoRate: orgChanges.length ? `${Math.round(100 * reverted / orgChanges.length)}%` : "—",
      autoRevertRate: orgChanges.length ? `${Math.round(100 * eventRows.filter((e) => e.org_id === orgId && e.event_name === "change_undone" && (e.properties as Record<string, unknown>)?.automatic === true).length / orgChanges.length)}%` : "—",
      runs: `${orgRuns.filter((r) => r.status === "completed").length} / ${orgRuns.filter((r) => r.status === "failed").length}` };
  });
  const variants = Object.keys(EXPERIMENTS.audit_paywall.variants).map((variant) => {
    const rows = (experiments.data ?? []).filter((r) => r.variant === variant);
    const unique = (event: string) => new Set(rows.filter((r) => r.event === event).map((r) => r.visitor_id)).size;
    const visitors = unique("exposure"); const clicks = unique("signup_click"); const completed = unique("signup_completed");
    return { variant, visitors, clicks, completed, rate: experimentCompletionRate(completed, visitors) };
  });
  const costsBySite = new Map<string, number>();
  for (const row of costs.data ?? []) if (row.site_id) costsBySite.set(row.site_id, (costsBySite.get(row.site_id) ?? 0) + Number(row.cost_micro));
  for (const row of llm.data ?? []) if (row.site_id) costsBySite.set(row.site_id, (costsBySite.get(row.site_id) ?? 0) + Number(row.cost_micro ?? 0));
  return <div className="space-y-6">
    <header><h1 className="text-2xl font-semibold">Pilot overview</h1><p className="mt-1 text-sm text-zinc-600">Activation, decisions, reliability, and current-month cost across connected sites.</p></header>
    <section className="overflow-x-auto rounded-xl border bg-white"><table className="w-full min-w-[1050px] text-left text-sm"><thead><tr className="border-b bg-zinc-50">{["Organization", "Sites", "Plan / status", "Minutes to preview", "Approval rate", "Undo rate", "Auto-revert rate", "Weekly runs done / failed", "Cost per site this month"].map((h) => <th key={h} className="p-3">{h}</th>)}</tr></thead><tbody>{orgs.map((o) => <tr key={o.orgId} className="border-b"><td className="p-3">{o.orgId}</td><td className="p-3">{o.sites.length}</td><td className="p-3">{o.plan ? `${o.plan.plan_id} / ${o.plan.status}` : "No plan"}</td><td className="p-3">{o.minutesToPreview ?? "Not yet"}</td><td className="p-3">{o.approvalRate}</td><td className="p-3">{o.undoRate}</td><td className="p-3">{o.autoRevertRate}</td><td className="p-3">{o.runs}</td><td className="p-3">{o.sites.map((s) => <div key={s.id}>{s.url}: {dollars(costsBySite.get(s.id) ?? 0)}</div>)}</td></tr>)}</tbody></table>{!orgs.length ? <p className="p-4 text-sm text-zinc-600">No connected pilot sites yet.</p> : null}</section>
    <section className="space-y-3"><h2 className="text-lg font-semibold">Audit paywall experiment</h2><div className="overflow-x-auto rounded-xl border bg-white"><table className="w-full min-w-[540px] text-left text-sm"><thead><tr className="border-b bg-zinc-50">{["Variant", "Visitors", "Sign-up clicks", "Completed sign-ups", "Completion rate"].map((h) => <th key={h} className="p-3">{h}</th>)}</tr></thead><tbody>{variants.map((v) => <tr key={v.variant} className="border-b"><td className="p-3">{v.variant}</td><td className="p-3">{v.visitors}</td><td className="p-3">{v.clicks}</td><td className="p-3">{v.completed}</td><td className="p-3">{v.rate}</td></tr>)}</tbody></table>{variants.every((v) => !v.visitors) ? <p className="p-4 text-sm text-zinc-600">No visitors have entered this experiment yet; rates are shown as zero.</p> : null}</div></section>
  </div>;
}
