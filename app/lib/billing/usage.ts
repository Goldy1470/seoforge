import type { SupabaseClient } from "@supabase/supabase-js";
import { requireOrgId } from "@/lib/db/scope";
import { rollupUsage } from "@/lib/tools/billing/usage";

function monthStart(now: Date): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

function weekStart(now: Date): string {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - daysSinceMonday);
  return date.toISOString();
}

type UsageRow = { usage?: { pagesFetched?: number; llmTokens?: number } | null };

/** Reads the tenant's current counters; Clerk membership count is supplied by the server caller. */
export async function loadBillingUsage(
  db: SupabaseClient,
  orgId: string,
  options: { now?: Date; seats?: number } = {},
) {
  const org = requireOrgId({ orgId });
  const now = options.now ?? new Date();
  const [sites, weeklyChanges, drafts, citations, runs, llm, providerCosts, botEvents] = await Promise.all([
    db.from("sites").select("id", { count: "exact", head: true }).eq("org_id", org).neq("status", "archived"),
    db.from("site_changes").select("id", { count: "exact", head: true }).eq("org_id", org).gte("created_at", weekStart(now)).in("status", ["pending", "applied", "draft"]),
    db.from("site_changes").select("id", { count: "exact", head: true }).eq("org_id", org).eq("field", "content").eq("status", "draft").gte("created_at", monthStart(now)),
    db.from("ai_citation_checks").select("id", { count: "exact", head: true }).eq("org_id", org).gte("created_at", monthStart(now)),
    db.from("agent_runs").select("usage").eq("org_id", org).gte("created_at", monthStart(now)),
    db.from("llm_usage").select("input_tokens,output_tokens").eq("org_id", org).gte("created_at", monthStart(now)),
    db.from("provider_costs").select("cost_micro").eq("org_id", org).gte("created_at", monthStart(now)),
    db.from("bot_events").select("id", { count: "exact", head: true }).eq("org_id", org).gte("created_at", monthStart(now)),
  ]);
  const errors = [sites, weeklyChanges, drafts, citations, runs, llm, providerCosts, botEvents].filter((result) => result.error);
  if (errors.length) throw new Error("Could not load current billing usage");
  const runRows = (runs.data ?? []) as UsageRow[];
  const pagesFetched = runRows.reduce((sum, row) => sum + (row.usage?.pagesFetched ?? 0), 0);
  const tokens = (llm.data ?? []).reduce((sum, row) => sum + row.input_tokens + row.output_tokens, 0);
  const dataSpendMicro = (providerCosts.data ?? []).reduce((sum, row) => sum + Number(row.cost_micro ?? 0), 0);
  return rollupUsage({
    sites: sites.count ?? 0,
    changesThisWeek: weeklyChanges.count ?? 0,
    pagesFetched,
    newDraftsThisMonth: drafts.count ?? 0,
    aiCitationChecksThisMonth: citations.count ?? 0,
    botEventsThisMonth: botEvents.count ?? 0,
    seats: options.seats ?? 0,
    llmTokens: tokens,
    dataSpendMicro,
  });
}
