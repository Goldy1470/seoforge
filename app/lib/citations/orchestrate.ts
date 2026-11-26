import { buildGscDateWindows, gscPropertyForSite } from "@/lib/agent/observe";
import type { DataProvider } from "@/lib/tools/data/types";
import type { GoogleSearchConsole } from "@/lib/tools/google/types";
import { mergeSeeds, seedQueriesFromGsc } from "./seed-queries";
import { aggregateWeekly, opportunitiesFromWeekly } from "./aggregate";
import { runCitationCheckForQuery, toCheckRecords, type ApiAnswerChecker } from "./track";
import { canRunCitationCheck } from "./limits";
import type { CitationStore } from "./store";
import type { CitationCheckRecord } from "./types";

export type CitationRunSummary = {
  queriesChecked: number;
  checksUsed: number;
  sources: { googleAiOverviews: boolean; apiAnswers: boolean; searchConsole: boolean };
  weekly: ReturnType<typeof aggregateWeekly>;
  opportunities: ReturnType<typeof opportunitiesFromWeekly>;
  blocked?: string;
  notes: string[];
};

export type CitationBatchDeps = {
  /** AI Overview citations (treg.to / SerpApi). Omit when not configured. */
  data?: DataProvider;
  /** Real API answer checker. Omit when not configured: never faked in production. */
  apiAnswer?: ApiAnswerChecker;
  /** The site's Search Console, used to pick the questions people already search. */
  gsc?: GoogleSearchConsole;
  /** Questions the owner asked Rankra to track (site settings). */
  trackedQuestions?: string[];
  /** Competitor hosts the owner named (site settings). */
  competitors?: string[];
  now?: Date;
};

export async function runWeeklyCitationBatch(input: {
  orgId: string;
  siteId: string;
  siteUrl: string;
  planId: string;
  /** Checks already used this month (one check = one query on one source). */
  checksThisMonth: number;
  store: CitationStore;
  maxQueries?: number;
  deps: CitationBatchDeps;
}): Promise<CitationRunSummary> {
  const { deps } = input;
  const sources = { googleAiOverviews: Boolean(deps.data), apiAnswers: Boolean(deps.apiAnswer), searchConsole: Boolean(deps.gsc) };
  const empty = (blocked: string, notes: string[] = []): CitationRunSummary => ({
    queriesChecked: 0,
    checksUsed: 0,
    sources,
    weekly: aggregateWeekly(input.siteId, []),
    opportunities: [],
    blocked,
    notes,
  });

  const gate = canRunCitationCheck(input.planId, input.checksThisMonth);
  if (!gate.allowed) return empty(gate.reason ?? "Monthly AI answer check limit reached.");
  if (!deps.data && !deps.apiAnswer) {
    return empty("No AI answer source is set up yet, so nothing was checked.");
  }

  const notes: string[] = [];
  const ownHost = new URL(input.siteUrl).hostname.replace(/^www\./, "");
  const tracked = (deps.trackedQuestions ?? []).map((q) => q.trim()).filter(Boolean);

  let searched: string[] = [];
  if (deps.gsc) {
    try {
      const ctx = { orgId: input.orgId };
      const property = gscPropertyForSite(await deps.gsc.listSites(ctx), input.siteUrl);
      if (!property) {
        notes.push("Search Console has no property for this site, so only your tracked questions were checked.");
      } else {
        const window = buildGscDateWindows(deps.now).current;
        const rows = await deps.gsc.searchAnalyticsQuery(
          { siteUrl: property, startDate: window.startDate, endDate: window.endDate, dimensions: ["query"], rowLimit: 50 },
          ctx,
        );
        searched = seedQueriesFromGsc(rows.map((r) => ({ query: r.keys[0] ?? "", clicks: r.clicks ?? undefined })));
      }
    } catch {
      notes.push("Search Console could not be read this time, so only your tracked questions were checked.");
    }
  } else {
    notes.push("Search Console isn't connected, so only your tracked questions were checked.");
  }

  const queries = mergeSeeds(tracked, searched).slice(0, Math.max(0, input.maxQueries ?? 5));
  if (!queries.length) {
    return empty("No questions to check yet. Connect Search Console or add questions to track in site settings.", notes);
  }

  const cap = gate.remaining ?? Number.POSITIVE_INFINITY;
  const perQuery = (deps.data ? 1 : 0) + (deps.apiAnswer ? 1 : 0);
  const records: CitationCheckRecord[] = [];
  let checked = 0;
  for (const query of queries) {
    if (records.length + perQuery > cap) {
      notes.push("Stopped early: this month's AI answer check limit was reached.");
      break;
    }
    const result = await runCitationCheckForQuery(input.orgId, input.siteId, query, {
      ...(deps.data ? { data: deps.data } : {}),
      ...(deps.apiAnswer ? { apiAnswer: deps.apiAnswer } : {}),
      ownHost,
      competitors: deps.competitors ?? [],
    });
    records.push(...toCheckRecords(input.orgId, input.siteId, query, result));
    checked += 1;
  }

  if (records.length) await input.store.insertMany(records);
  const weekly = aggregateWeekly(input.siteId, records);
  return {
    queriesChecked: checked,
    checksUsed: records.length,
    sources,
    weekly,
    opportunities: opportunitiesFromWeekly(weekly),
    notes,
  };
}
