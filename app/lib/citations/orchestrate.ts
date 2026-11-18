import { createFakeDataProvider } from "@/lib/tools/data/fake";
import { createFakeGsc } from "@/lib/tools/google/fake";
import { mergeSeeds, seedQueriesFromGsc, seedQueriesFromPaa } from "./seed-queries";
import { aggregateWeekly, opportunitiesFromWeekly } from "./aggregate";
import { runCitationCheckForQuery, toCheckRecords } from "./track";
import { canRunCitationCheck } from "./limits";
import type { CitationStore } from "./store";

export type CitationRunSummary = {
  queriesChecked: number;
  weekly: ReturnType<typeof aggregateWeekly>;
  opportunities: ReturnType<typeof opportunitiesFromWeekly>;
  blocked?: string;
};

export async function runWeeklyCitationBatch(input: {
  orgId: string;
  siteId: string;
  ownHost: string;
  planId: string;
  checksThisMonth: number;
  store: CitationStore;
  maxQueries?: number;
}): Promise<CitationRunSummary> {
  const gate = canRunCitationCheck(input.planId, input.checksThisMonth);
  if (!gate.allowed) {
    return {
      queriesChecked: 0,
      weekly: aggregateWeekly(input.siteId, []),
      opportunities: [],
      blocked: gate.reason,
    };
  }

  const gsc = createFakeGsc();
  const analytics = await gsc.searchAnalyticsQuery(
    {
      siteUrl: `https://${input.ownHost}/`,
      startDate: "2025-01-01",
      endDate: "2025-01-31",
      dimensions: ["query"],
      rowLimit: 10,
    },
    { orgId: input.orgId },
  );
  const gscQueries = seedQueriesFromGsc(analytics.map((r) => ({ query: r.keys[0] ?? "", clicks: r.clicks ?? undefined })));
  const paa = seedQueriesFromPaa([
    { question: "best affordable SEO agent", seed: "seo", parent: null, depth: 0, cluster: "seo agent", intent: "commercial" },
  ]);
  const queries = mergeSeeds(gscQueries, paa).slice(0, input.maxQueries ?? 3);

  const data = createFakeDataProvider();
  const deps = { data, ownHost: input.ownHost, competitors: ["competitor.com"] };
  const allRecords = [];
  for (const query of queries) {
    const { aio, api, costMicro } = await runCitationCheckForQuery(input.orgId, input.siteId, query, deps);
    allRecords.push(...toCheckRecords(input.orgId, input.siteId, query, aio, api, costMicro));
  }
  await input.store.insertMany(allRecords);
  const weekly = aggregateWeekly(input.siteId, allRecords);
  return {
    queriesChecked: queries.length,
    weekly,
    opportunities: opportunitiesFromWeekly(weekly),
  };
}
