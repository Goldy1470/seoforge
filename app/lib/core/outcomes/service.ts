import { deriveOutcome, windowEndingBefore, windowStartingAfter } from "./measurement";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { GoogleSearchConsole } from "../../tools/google/types";

export type OutcomeCandidate = {
  id: string; org_id: string; site_id: string; target_url: string; status: string;
  created_at: string; field: string; reason: string | null; idempotency_key: string | null;
};
export type OutcomeWindow = {
  change_id: string; org_id: string; site_id: string; target_url: string; metric: string;
  before_start: string; before_end: string; after_start: string; after_end: string; due_at: string;
};
export type OutcomeMeasurement = OutcomeWindow & {
  before_value: number | null; after_value: number | null; verdict: string | null;
  ga4_before_values?: Record<string, number> | null; ga4_after_values?: Record<string, number> | null; ga4_event_names?: string[] | null;
};

export function outcomeWindowFor(change: OutcomeCandidate): OutcomeWindow {
  const changedAt = new Date(change.created_at);
  const [before_start, before_end] = windowEndingBefore(changedAt);
  const [after_start, after_end] = windowStartingAfter(changedAt);
  const due = new Date(`${after_end}T00:00:00.000Z`);
  due.setUTCDate(due.getUTCDate() + 4);
  return { change_id: change.id, org_id: change.org_id, site_id: change.site_id, target_url: change.target_url, metric: "page_clicks", before_start, before_end, after_start, after_end, due_at: due.toISOString() };
}

export type OutcomeStore = {
  due(now: string, siteId?: string): Promise<OutcomeMeasurement[]>;
  record(row: OutcomeMeasurement & { verdict: string; measured_at: string }): Promise<void>;
  appliedChangesWithoutOutcome(limit: number): Promise<OutcomeCandidate[]>;
  arm(window: OutcomeWindow): Promise<void>;
};
export type OutcomeGsc = {
  aggregatePageClicks(input: { orgId: string; siteId: string; page: string; startDate: string; endDate: string }): Promise<number | null>;
};
export type OutcomeGa4 = {
  aggregateLandingPageEvents(input: { orgId: string; propertyId: string; events: string[]; page: string; startDate: string; endDate: string }): Promise<Record<string, number> | null>;
};

export function createGscOutcomeReader(gsc: GoogleSearchConsole, siteUrlFor: (orgId: string, siteId: string) => Promise<string | null>): OutcomeGsc {
  return {
    async aggregatePageClicks(input) {
      const siteUrl = await siteUrlFor(input.orgId, input.siteId);
      if (!siteUrl) return null;
      const rows = await gsc.searchAnalyticsQuery({ siteUrl, startDate: input.startDate, endDate: input.endDate, dimensions: ["page"], rowLimit: 25_000 }, { orgId: input.orgId });
      const pageRows = rows.filter((row) => row.keys[0]?.replace(/\/$/, "") === input.page.replace(/\/$/, ""));
      return pageRows.length ? pageRows.reduce((sum, row) => sum + (row.clicks ?? 0), 0) : null;
    },
  };
}

export function createSupabaseOutcomeStore(client: SupabaseClient): OutcomeStore {
  return {
    async appliedChangesWithoutOutcome(limit) {
      const unarmed: OutcomeCandidate[] = [];
      const pageSize = 500;
      for (let offset = 0; unarmed.length < limit; offset += pageSize) {
        const { data: changes, error } = await client.from("site_changes").select("id,org_id,site_id,target_url,status,created_at,field,reason,idempotency_key")
          .eq("status", "applied").order("created_at", { ascending: true }).range(offset, offset + pageSize - 1);
        if (error) throw new Error(error.message);
        const rows = (changes ?? []) as OutcomeCandidate[];
        if (!rows.length) break;
        const { data: outcomes, error: outcomeError } = await client.from("outcomes").select("change_id").in("change_id", rows.map((row) => row.id));
        if (outcomeError) throw new Error(outcomeError.message);
        const armed = new Set((outcomes ?? []).map((row) => row.change_id));
        unarmed.push(...rows.filter((row) => !armed.has(row.id)).slice(0, limit - unarmed.length));
        if (rows.length < pageSize) break;
      }
      return unarmed;
    },
    async arm(window) {
      const { error } = await client.from("outcomes").insert({
        org_id: window.org_id, site_id: window.site_id, change_id: window.change_id, metric: window.metric,
        before_start: window.before_start, before_end: window.before_end, after_start: window.after_start,
        after_end: window.after_end, due_at: window.due_at, before_value: null, after_value: null, verdict: null,
      });
      if (error && error.code !== "23505") throw new Error(error.message);
    },
    async due(now, siteId) {
      let query = client.from("outcomes").select("id,org_id,site_id,change_id,metric,before_start,before_end,after_start,after_end,due_at,before_value,after_value,verdict,ga4_before_values,ga4_after_values,ga4_event_names")
        .is("verdict", null).lte("due_at", now).order("due_at", { ascending: true }).limit(500);
      if (siteId) query = query.eq("site_id", siteId);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as Array<OutcomeMeasurement & { id: string }>;
      const withTargets = await Promise.all(rows.map(async (row) => {
        const { data: change, error: changeError } = await client.from("site_changes").select("target_url").eq("org_id", row.org_id).eq("id", row.change_id).maybeSingle();
        if (changeError) throw new Error(changeError.message);
        return { ...row, target_url: change?.target_url ?? "" };
      }));
      return withTargets;
    },
    async record(row) {
      const { error } = await client.from("outcomes").update({ before_value: row.before_value, after_value: row.after_value, verdict: row.verdict, measured_at: row.measured_at,
        ga4_before_values: row.ga4_before_values ?? null, ga4_after_values: row.ga4_after_values ?? null, ga4_event_names: row.ga4_event_names ?? null })
        .eq("org_id", row.org_id).eq("change_id", row.change_id).eq("metric", row.metric).is("verdict", null);
      if (error) throw new Error(error.message);
    },
  };
}

export async function armAppliedOutcomes(store: OutcomeStore, limit = 100): Promise<number> {
  const changes = await store.appliedChangesWithoutOutcome(limit);
  for (const change of changes) await store.arm(outcomeWindowFor(change));
  return changes.length;
}

export async function measureDueOutcomes(
  store: OutcomeStore,
  gsc: OutcomeGsc,
  now = new Date(),
  ga4?: { reader: OutcomeGa4; configFor: (orgId: string, siteId: string) => Promise<{ propertyId: string; events: string[] } | null> },
  siteId?: string,
  maxRows = 20,
): Promise<number> {
  const due = (await store.due(now.toISOString(), siteId)).slice(0, Math.max(0, maxRows));
  let recorded = 0;
  for (const row of due) {
    if (row.verdict) continue;
    const [before_value, after_value] = await Promise.all([
      gsc.aggregatePageClicks({ orgId: row.org_id, siteId: row.site_id, page: row.target_url, startDate: row.before_start, endDate: row.before_end }),
      gsc.aggregatePageClicks({ orgId: row.org_id, siteId: row.site_id, page: row.target_url, startDate: row.after_start, endDate: row.after_end }),
    ]);
    let ga4_before_values: Record<string, number> | null = null;
    let ga4_after_values: Record<string, number> | null = null;
    let ga4_event_names: string[] | null = null;
    const ga4Config = await ga4?.configFor(row.org_id, row.site_id);
    if (ga4 && ga4Config?.events.length) {
      ga4_event_names = ga4Config.events.slice(0, 3);
      try {
        [ga4_before_values, ga4_after_values] = await Promise.all([
          ga4.reader.aggregateLandingPageEvents({ orgId: row.org_id, propertyId: ga4Config.propertyId, events: ga4Config.events, page: row.target_url, startDate: row.before_start, endDate: row.before_end }),
          ga4.reader.aggregateLandingPageEvents({ orgId: row.org_id, propertyId: ga4Config.propertyId, events: ga4Config.events, page: row.target_url, startDate: row.after_start, endDate: row.after_end }),
        ]);
      } catch {
        // GA4 is supplemental; a stale Analytics grant must not stop the GSC outcome from being recorded.
        ga4_before_values = null;
        ga4_after_values = null;
      }
    }
    const verdict = deriveOutcome([{ before: before_value, after: after_value }]);
    await store.record({ ...row, before_value, after_value, ga4_before_values, ga4_after_values, ga4_event_names, verdict, measured_at: now.toISOString() });
    recorded += 1;
  }
  return recorded;
}
