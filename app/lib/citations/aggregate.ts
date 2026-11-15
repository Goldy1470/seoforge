import type { CitationCheckRecord, CitationOpportunity, WeeklyCitationState } from "./types";

export function weekKey(date = new Date()): string {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay());
  return d.toISOString().slice(0, 10);
}

export function aggregateWeekly(siteId: string, records: CitationCheckRecord[]): WeeklyCitationState {
  const state: WeeklyCitationState = {
    weekKey: weekKey(),
    siteId,
    byPlatform: {
      google_aio: { checks: 0, cited: 0, weakQueries: [] },
      api_answer: { checks: 0, cited: 0, weakQueries: [] },
    },
  };
  for (const r of records) {
    const bucket = state.byPlatform[r.platform];
    bucket.checks += 1;
    if (r.result.ownDomainCount > 0) bucket.cited += 1;
    else bucket.weakQueries.push(r.query);
  }
  return state;
}

export function opportunitiesFromWeekly(state: WeeklyCitationState): CitationOpportunity[] {
  const out: CitationOpportunity[] = [];
  for (const platform of ["google_aio", "api_answer"] as const) {
    const b = state.byPlatform[platform];
    for (const q of b.weakQueries.slice(0, 5)) {
      out.push({
        title: `No ${platform === "google_aio" ? "AI Overview" : "API answer"} citation`,
        query: q,
        platform,
        reason: "Own domain not cited for buying-intent query",
      });
    }
  }
  return out;
}
