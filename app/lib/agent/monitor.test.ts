import { describe, expect, it, vi } from "vitest";
import { runDailyMonitor } from "./monitor";
import { createFakeSiteConnector } from "../tools/site/fake";
import type { GoogleSearchConsole } from "../tools/google/types";

describe("daily monitor", () => {
  it("detects unexpected noindex and invalid schema without making network calls", async () => {
    const site = createFakeSiteConnector();
    site.listContent = async () => [{ id: "p", kind: "page", url: "https://example.test/p" }];
    site.getContent = async () => ({ html: '<meta name="robots" content="noindex"><script type="application/ld+json">{broken}</script>' });
    const findings = await runDailyMonitor(site);
    expect(findings.map((f) => f.code)).toEqual(["unexpected_noindex", "schema_error"]);
  });
  it("ignores expected noindex and flags sharp position loss and non-indexed URLs", async () => {
    const site = createFakeSiteConnector();
    site.listContent = async () => [{ id: "p", kind: "page", url: "https://example.test/p" }];
    const gsc: GoogleSearchConsole = {
      listSites: vi.fn(),
      searchAnalyticsQuery: vi.fn().mockResolvedValueOnce([{ keys: ["https://example.test/p"], clicks: 1, impressions: 5, ctr: 0.2, position: 8 }])
        .mockResolvedValueOnce([{ keys: ["https://example.test/p"], clicks: 2, impressions: 10, ctr: 0.2, position: 3 }]),
      inspectUrl: vi.fn().mockResolvedValue({ indexStatusResult: { coverageState: "Crawled - currently not indexed" } }),
      listSitemaps: vi.fn(),
    };
    const findings = await runDailyMonitor(site, { gsc, orgId: "o", siteUrl: "https://example.test/", expectedNoindexUrls: ["https://example.test/p"], now: new Date("2026-01-31T00:00:00Z") });
    expect(findings.map((f) => f.code)).toEqual(["position_drop", "deindexed"]);
  });
});
