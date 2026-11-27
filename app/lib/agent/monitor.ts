import type { SiteConnector } from "../tools/site/types";
import type { GoogleSearchConsole } from "../tools/google/types";

export type MonitorFinding = { code: string; message: string; severity: "warn" | "critical"; targetUrl?: string };

export async function runDailyMonitor(site: SiteConnector, options: {
  gsc?: GoogleSearchConsole; orgId?: string; siteUrl?: string; expectedNoindexUrls?: string[]; now?: Date;
} = {}): Promise<MonitorFinding[]> {
  const findings: MonitorFinding[] = [];
  const health = await site.health();
  if (!health.ok) {
    findings.push({ code: "uptime", message: "Site health check failed", severity: "critical" });
  }
  const pages = (await site.listContent()).slice(0, 100);
  const expectedNoindex = new Set(options.expectedNoindexUrls ?? []);
  for (const page of pages) {
    const url = page.url ?? "";
    if (!url) continue;
    try {
      const [content, fields] = await Promise.all([site.getContent(page), site.getSeoFields(page)]);
      const html = content.html ?? "";
      const robots = fields.robots ?? "";
      const htmlRobots = html.match(/<meta\s+name=["'](?:robots|googlebot)["']\s+content=["']([^"']*)["'][^>]*>/i)?.[1] ?? "";
      if (/\bnoindex\b/i.test(`${robots} ${htmlRobots}`) && !expectedNoindex.has(url)) {
        findings.push({ code: "unexpected_noindex", message: "This page is marked noindex without a matching approved change.", severity: "critical", targetUrl: url });
      }
      for (const match of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
        try { JSON.parse(match[1] ?? ""); } catch { findings.push({ code: "schema_error", message: "Structured data contains invalid JSON.", severity: "warn", targetUrl: url }); break; }
      }
    } catch {
      findings.push({ code: "page_check_failed", message: "Rankra could not inspect this page.", severity: "warn", targetUrl: url });
    }
  }

  if (options.gsc && options.orgId && options.siteUrl) {
    const now = options.now ?? new Date();
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 3));
    const currentStart = new Date(end); currentStart.setUTCDate(end.getUTCDate() - 6);
    const previousEnd = new Date(currentStart); previousEnd.setUTCDate(currentStart.getUTCDate() - 1);
    const previousStart = new Date(previousEnd); previousStart.setUTCDate(previousEnd.getUTCDate() - 6);
    const day = (d: Date) => d.toISOString().slice(0, 10);
    const [current, previous] = await Promise.all([
      options.gsc.searchAnalyticsQuery({ siteUrl: options.siteUrl, startDate: day(currentStart), endDate: day(end), dimensions: ["page"], rowLimit: 1000 }, { orgId: options.orgId }),
      options.gsc.searchAnalyticsQuery({ siteUrl: options.siteUrl, startDate: day(previousStart), endDate: day(previousEnd), dimensions: ["page"], rowLimit: 1000 }, { orgId: options.orgId }),
    ]);
    const oldPositions = new Map(previous.filter((row) => row.position !== null).map((row) => [row.keys[0], row.position!]));
    for (const row of current) {
      const old = oldPositions.get(row.keys[0]);
      if (old !== undefined && row.position !== null && row.position - old >= 3) {
        findings.push({ code: "position_drop", message: `Average search position dropped ${Math.round((row.position - old) * 10) / 10} places over the last two weeks.`, severity: "warn", targetUrl: row.keys[0] });
      }
    }
    for (const page of pages.slice(0, 20)) {
      if (!page.url) continue;
      try {
        const inspected = await options.gsc.inspectUrl(options.siteUrl, page.url, { orgId: options.orgId }) as { inspectionResult?: { indexStatusResult?: { coverageState?: string } }; indexStatusResult?: { coverageState?: string } };
        const state = inspected.inspectionResult?.indexStatusResult?.coverageState ?? inspected.indexStatusResult?.coverageState ?? "";
        if (state && (!/indexed/i.test(state) || /not indexed|excluded|blocked|error/i.test(state))) findings.push({ code: "deindexed", message: `Search Console reports this page as ${state}.`, severity: "critical", targetUrl: page.url });
      } catch { /* URL inspection is optional and can be quota-limited. */ }
    }
  }
  return findings;
}
