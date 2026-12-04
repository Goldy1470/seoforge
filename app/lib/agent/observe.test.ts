import { describe, expect, it } from "vitest";
import type { SiteContext } from "./context";
import { buildGscDateWindows, observe, type SafeFetcher } from "./observe";
import type { GoogleSearchConsole, GscQueryRow } from "../tools/google/types";
import type { DataProvider } from "../tools/data/types";
import { createFakeSiteConnector } from "../tools/site/fake";

const html = `<!doctype html><html><head><title>Clear Product Guide for Growing Teams</title><meta name="description" content="A useful product guide with pricing, proof, and expert support for growing teams."><link rel="canonical" href="https://example.test/guide"></head><body><h1>Product guide</h1><h2>How does this work?</h2><p>This product guide explains the service in detail and provides practical examples for every growing team.</p><img src="/hero.png" alt="Product dashboard"><meta name="viewport" content="width=device-width, initial-scale=1"><script type="application/ld+json">{"@type":"Article"}</script></body></html>`;

function context(pages = 5, connectedGsc = true): SiteContext {
  const connections: SiteContext["connections"] = connectedGsc ? [{
    id: "gsc_conn", org_id: "org_1", site_id: "site_1", connector_type: "google_search_console",
    vault_secret_id: null, status: "active", created_at: "2026-01-01T00:00:00Z",
  }] : [];
  return {
    orgId: "org_1", siteId: "site_1",
    site: { id: "site_1", org_id: "org_1", url: "https://example.test/", platform: "wordpress", status: "active", settings: {}, created_at: "2026-01-01T00:00:00Z" },
    businessProfile: { business_description: "", services: [], locations: [], important_pages: [], competitors: [], tracked_questions: [] },
    settings: { autonomy: "approve_all", protectedPaths: [], topicsToAvoid: [], brandVoiceNotes: "", weeklyChangeCap: 5, dryRun: true, killSwitch: false },
    plan: { id: "starter", limits: { pages_fetched: pages, data_spend_micro: 100 } },
    connections, siteConnection: null, siteConnectionSecret: null,
    gscConnection: connections[0] ?? null,
  };
}

function pageRows(urls: string[], values: number[]): GscQueryRow[] {
  return urls.map((url, index) => ({ keys: [url], clicks: values[index] ?? null, impressions: values[index] ?? null, ctr: null, position: index + 1 }));
}

function fakeGsc(urls: string[], calls: Array<{ startDate: string; endDate: string; dimensions?: string[] }>, missingMetrics = false): GoogleSearchConsole {
  return {
    listSites: async () => [{ siteUrl: "https://example.test/" }],
    searchAnalyticsQuery: async (params) => {
      calls.push({ startDate: params.startDate, endDate: params.endDate, dimensions: params.dimensions });
      if (params.dimensions?.[0] === "query") {
        return [
          { keys: ["product guide"], clicks: missingMetrics ? null : 4, impressions: missingMetrics ? null : 40, ctr: null, position: null },
          { keys: ["product support"], clicks: missingMetrics ? null : 3, impressions: missingMetrics ? null : 30, ctr: null, position: null },
          { keys: ["growing teams"], clicks: missingMetrics ? null : 2, impressions: missingMetrics ? null : 20, ctr: null, position: null },
        ];
      }
      if (params.dimensions?.length === 2) {
        return urls.map((url, i) => ({ keys: [url, "product guide"], clicks: 1, impressions: 20 - i, ctr: 0.05, position: i + 1 }));
      }
      if (params.startDate === "2026-10-19") return missingMetrics ? [] : pageRows(urls, [100, 400, 200, 50, 300]);
      return pageRows(urls, [40, 30, 20, 10, 5]);
    },
    inspectUrl: async () => ({}),
    listSitemaps: async () => ({}),
  };
}

function fakeFetcher(options: { urls: string[]; budget?: number }): SafeFetcher {
  return async (rawUrl) => {
    const url = new URL(rawUrl);
    if (url.pathname === "/robots.txt") return { url: rawUrl, status: 200, text: "User-agent: *\nAllow: /", bodyBytes: 20, headers: { "content-type": "text/plain" } };
    if (url.pathname === "/llms.txt") return { url: rawUrl, status: 200, text: "# Site overview", bodyBytes: 15, headers: { "content-type": "text/plain" } };
    if (url.pathname.endsWith(".xml")) return { url: rawUrl, status: 200, text: "<urlset></urlset>", bodyBytes: 18, headers: { "content-type": "application/xml" } };
    options.urls.push(rawUrl);
    const pageHtml = html.replace("https://example.test/guide", rawUrl);
    return { url: rawUrl, status: 200, text: pageHtml, bodyBytes: pageHtml.length, headers: { "content-type": "text/html" } };
  };
}

function fakeContentSite() {
  const site = createFakeSiteConnector();
  const urls = ["/a", "/b", "/c", "/d", "/e"].map((path) => `https://example.test${path}`);
  return { ...site, listContent: async () => urls.map((url, index) => ({ id: `page_${index}`, kind: "page" as const, url })) };
}

describe("real observation pipeline", () => {
  it("uses 28 complete days and the preceding 28 days with the Search Console lag", () => {
    expect(buildGscDateWindows(new Date("2026-11-18T12:00:00.000Z"))).toEqual({
      current: { startDate: "2026-10-19", endDate: "2026-11-15" },
      previous: { startDate: "2026-09-21", endDate: "2026-10-18" },
    });
  });

  it("prioritizes GSC pages, respects the plan page cap, and reads per-page and per-query metrics", async () => {
    const fetched: string[] = [];
    const gscCalls: Array<{ startDate: string; endDate: string; dimensions?: string[] }> = [];
    const urls = ["/a", "/b", "/c", "/d", "/e"].map((path) => `https://example.test${path}`);
    const result = await observe({
      site: fakeContentSite(), siteContext: context(2), gsc: fakeGsc(urls, gscCalls),
      fetcher: fakeFetcher({ urls: fetched }), now: () => new Date("2026-11-18T12:00:00Z"),
    }, "org_1", "site_1");
    expect(result.pages).toHaveLength(2);
    expect(result.pages.map((page) => page.url)).toEqual([urls[1], urls[4]]);
    expect(result.pages[0]?.metrics.current?.impressions).toBe(400);
    expect(result.queries[0]?.query).toBe("product guide");
    expect(gscCalls).toHaveLength(5);
    expect(gscCalls.every((call) => call.startDate === "2026-10-19" || call.startDate === "2026-09-21")).toBe(true);
    expect(fetched).toHaveLength(2);
    expect(result.budgetUsed.pagesFetched).toBe(2);
  });

  it("keeps absent Search Console values null instead of converting them to zero", async () => {
    const urls = ["https://example.test/a"];
    const gscCalls: Array<{ startDate: string; endDate: string; dimensions?: string[] }> = [];
    const result = await observe({
      site: fakeContentSite(), siteContext: context(5), gsc: fakeGsc(urls, gscCalls, true),
      fetcher: fakeFetcher({ urls: [] }), now: () => new Date("2026-11-18T12:00:00Z"),
    }, "org_1", "site_1");
    expect(result.pages[0]?.metrics.current).toBeNull();
    expect(result.queries[0]?.current).toEqual({ clicks: null, impressions: null, ctr: null, position: null });
  });

  it("stops page fetches when the per-run fetch budget is spent", async () => {
    const fetched: string[] = [];
    const result = await observe({
      site: fakeContentSite(), siteContext: context(5), fetcher: fakeFetcher({ urls: fetched }),
      maxFetches: 2, now: () => new Date("2026-11-18T12:00:00Z"),
    }, "org_1", "site_1");
    expect(result.budgetUsed.fetches).toBe(2);
    expect(result.budgetUsed.pagesFetched).toBe(0);
    expect(result.pages.every((page) => page.findings.some((finding) => finding.detail.includes("Fetch budget reached")))).toBe(true);
  });

  it("produces an observation without GSC and marks the source disconnected", async () => {
    const fetched: string[] = [];
    const result = await observe({
      site: fakeContentSite(), siteContext: context(5, false),
      gsc: fakeGsc([], []), fetcher: fakeFetcher({ urls: fetched }),
    }, "org_1", "site_1");
    expect(result.pages.length).toBeGreaterThan(0);
    expect(result.gsc.connected).toBe(false);
    expect(result.sourcesMissing).toContain("gsc: not connected");
    expect(result.pages[0]?.metrics).toEqual({ current: null, previous: null });
  });

  it("only requests optional market data for top queries within the remaining spend cap", async () => {
    let spent = 0;
    const requestedCaps: number[] = [];
    const data: DataProvider = {
      getSpendMicro: () => spent,
      keywordVolume: async () => [],
      serpOrganic: async (_query, _location, callContext) => {
        const maxCost = callContext.maxCostMicro ?? 0;
        requestedCaps.push(maxCost);
        spent += Math.min(25, maxCost);
        return [];
      },
      backlinksSummary: async () => ({ referringDomains: null, backlinks: null }),
      backlinkCompetitors: async () => [],
      rankedKeywords: async () => [],
      aiOverviewCitations: async (query) => ({ query, references: [] }),
    };
    const baseContext = context(5);
    baseContext.site.settings = { market_location_code: 2840 };
    const urls = ["https://example.test/a"];
    const result = await observe({
      site: fakeContentSite(), siteContext: baseContext, gsc: fakeGsc(urls, []), data,
      fetcher: fakeFetcher({ urls: [] }), now: () => new Date("2026-11-18T12:00:00Z"), marketQueryLimit: 5,
    }, "org_1", "site_1", { maxChanges: 5, maxPagesFetched: 5, maxLlmTokens: 100, maxDataSpendMicro: 60 });
    expect(requestedCaps).toEqual([60, 35, 10]);
    expect(result.budgetUsed.dataSpendMicro).toBe(60);
    expect(result.budgetUsed.marketQueries).toBe(3);
  });
});
