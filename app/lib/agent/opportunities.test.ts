import { describe, expect, it } from "vitest";
import type { OpportunityRow } from "../db/types";
import type { SiteContext } from "./context";
import type { Observation, ObservedPage } from "./observe";
import { mapObservationToOpportunities, persistAndDedupeOpportunities } from "./opportunities";

const context = (settings: Partial<SiteContext["settings"]> = {}): SiteContext => ({
  orgId: "org-a", siteId: "site-a",
  site: { id: "site-a", org_id: "org-a", url: "https://example.com", platform: "wordpress", status: "active", settings: {}, created_at: "2026-01-01T00:00:00Z" },
  businessProfile: { business_description: "", services: [], locations: [], important_pages: [], competitors: [], tracked_questions: [] },
  settings: { autonomy: "auto_low", protectedPaths: [], topicsToAvoid: [], brandVoiceNotes: "", weeklyChangeCap: 5, dryRun: true, killSwitch: false, ...settings },
  plan: { id: "starter", limits: {} }, connections: [], siteConnection: null, siteConnectionSecret: null, gscConnection: null,
});

function page(id: string, options: { url?: string; finding?: string; impressions?: number | null; position?: number | null } = {}): ObservedPage {
  const check = options.finding ?? "1-title";
  return {
    id, kind: "page", url: options.url ?? `https://example.com/${id}`, canonicalUrl: options.url ?? `https://example.com/${id}`,
    title: "Example page title that is long enough", metaDescription: null, rubricScore: null, wordCount: 100,
    findings: [{ source: "on_page", check, status: "warn", detail: `Fix ${check}`, evidence: {} }],
    metrics: { current: { clicks: 1, impressions: options.impressions ?? null, ctr: null, position: options.position ?? null }, previous: null },
    primaryQuery: "example service",
  };
}

function observation(pages: ObservedPage[]): Observation {
  return {
    rubricScore: null, gscRows: null, siteHealthy: true,
    siteSummary: { url: "https://example.com", pagesDiscovered: pages.length, pagesAudited: pages.length, rubricScore: null, gscConnected: false },
    pages, queries: [], gsc: { connected: false, siteUrl: null, currentWindow: { startDate: "2026-01-01", endDate: "2026-01-28" }, previousWindow: { startDate: "2025-12-01", endDate: "2025-12-28" } },
    sourcesUsed: [], sourcesMissing: ["gsc: not connected"], budgetUsed: { fetches: 0, pagesFetched: pages.length, marketQueries: 0, dataSpendMicro: 0 },
  };
}

describe("opportunity mapping", () => {
  it.each([
    ["1-title", "title", "title"],
    ["2-meta", "meta_description", "metaDescription"],
    ["5-images", "alt_text", "altText"],
    ["structured_data", "schema", "schema"],
    ["canonical", "canonical", "canonical"],
    ["robots_meta", "noindex", "robotsMeta"],
  ] as const)("maps %s to %s targeting %s", (check, type, field) => {
    const result = mapObservationToOpportunities(observation([page("p", { finding: check })]), context(), new Date("2026-11-18T00:00:00Z"));
    expect(result).toHaveLength(1);
    expect(result[0]?.type).toBe(type);
    expect(result[0]?.target.field).toBe(field);
    expect(result[0]?.evidence.check).toBe(check);
  });

  it("ranks pages with impressions at positions 5-20 above cosmetic work on no-traffic pages", () => {
    const results = mapObservationToOpportunities(observation([
      page("high", { finding: "1-title", impressions: 800, position: 12 }),
      page("cosmetic", { finding: "5-images", impressions: 0, position: null }),
    ]), context());
    expect(results[0]?.target.pageId).toBe("high");
    expect(results[0]!.score).toBeGreaterThan(results[1]!.score);
  });

  it("boosts pages the owner marked as important", () => {
    const siteContext = context();
    siteContext.businessProfile.important_pages = ["https://www.example.com/priority/"];
    const result = mapObservationToOpportunities(observation([
      page("priority", { url: "https://example.com/priority", impressions: 100, position: 30 }),
      page("other", { url: "https://example.com/other", impressions: 100, position: 30 }),
    ]), siteContext);
    expect(result.find((item) => item.target.pageId === "priority")?.score)
      .toBeGreaterThan(result.find((item) => item.target.pageId === "other")?.score ?? 0);
  });
  it("filters protected paths and excluded topics, and returns no work when checks pass", () => {
    const findings = observation([
      page("protected", { url: "https://example.com/account/profile" }),
      { ...page("topic"), title: "Vaping products" },
    ]);
    expect(mapObservationToOpportunities(findings, context({ protectedPaths: ["/account"], topicsToAvoid: ["vaping"] }))).toEqual([]);
    expect(mapObservationToOpportunities(observation([{ ...page("clean"), findings: [] }]), context())).toEqual([]);
  });

  it("deduplicates by target and type while preserving first-seen history", async () => {
    let rows: OpportunityRow[] = [];
    const repo = {
      async list() { return rows; },
      async insert(_org: string, row: Omit<OpportunityRow, "id" | "created_at" | "org_id">) {
        const saved = { ...row, id: "db-id", org_id: "org-a", created_at: "2026-11-01T00:00:00Z" } as OpportunityRow;
        rows.push(saved); return saved;
      },
      async update(_org: string, id: string, patch: Partial<OpportunityRow>) {
        rows = rows.map((row) => row.id === id ? { ...row, ...patch } : row);
        return rows.find((row) => row.id === id) ?? null;
      },
    };
    const candidate = mapObservationToOpportunities(observation([page("p"), page("p")]), context(), new Date("2026-11-18T00:00:00Z"));
    expect(candidate).toHaveLength(1);
    const first = await persistAndDedupeOpportunities("org-a", "site-a", candidate, repo, 5);
    expect(first[0]?.id).toBe("db-id");
    const secondCandidate = mapObservationToOpportunities(observation([page("p")]), context(), new Date("2026-11-19T00:00:00Z"));
    const second = await persistAndDedupeOpportunities("org-a", "site-a", secondCandidate, repo, 5);
    expect(rows).toHaveLength(1);
    expect(second[0]?.firstSeenAt).toBe("2026-11-18T00:00:00.000Z");
    expect(second[0]?.lastSeenAt).toBe("2026-11-19T00:00:00.000Z");
  });
});
