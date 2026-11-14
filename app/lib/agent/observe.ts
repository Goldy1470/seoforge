import { auditPage, auditContextFromHtml } from "../core/rubric";
import type { DataProvider } from "../tools/data/types";
import type { GoogleSearchConsole } from "../tools/google/types";
import type { SiteConnector } from "../tools/site/types";

export type Observation = {
  rubricScore: number | null;
  gscRows: number;
  siteHealthy: boolean;
};

export type ObserveDeps = {
  site: SiteConnector;
  gsc: GoogleSearchConsole;
  data?: DataProvider;
  sampleHtml?: string;
};

export async function observe(deps: ObserveDeps, orgId: string, siteId: string): Promise<Observation> {
  const html = deps.sampleHtml ?? "<html><head><title>Sample</title></head><body><h1>Sample</h1></body></html>";
  const ctx = auditContextFromHtml(html, { url: "https://example.com/" });
  const audit = auditPage(ctx);
  const rows = await deps.gsc.searchAnalyticsQuery(
    {
      siteUrl: "https://example.com/",
      startDate: "2026-01-01",
      endDate: "2026-01-07",
      rowLimit: 10,
    },
    { orgId },
  );
  void siteId;
  if (deps.data) await deps.data.keywordVolume(["sample"], { orgId, siteId });
  const health = await deps.site.health();
  return {
    rubricScore: audit.score.total_score,
    gscRows: rows.length,
    siteHealthy: health.ok,
  };
}
