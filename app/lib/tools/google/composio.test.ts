import { describe, it, expect, vi } from "vitest";
import { createComposioGsc } from "./composio";
import { COMPOSIO_GSC } from "./composio-actions";
import { createFakeGsc, createFakeGa4 } from "./fake";

describe("composio GSC client", () => {
  it("uses org id as composio user_id", async () => {
    const fetch = vi.fn(async () =>
      new Response(JSON.stringify({ data: { rows: [{ keys: ["q"], clicks: 1, impressions: 2, ctr: 0.5, position: 3 }] } })),
    );
    const gsc = createComposioGsc({ apiKey: "k", fetch: fetch as unknown as typeof fetch });
    const rows = await gsc.searchAnalyticsQuery(
      { siteUrl: "https://example.com/", startDate: "2026-01-01", endDate: "2026-01-07" },
      { orgId: "org_abc" },
    );
    expect(rows[0].keys).toEqual(["q"]);
    const body = JSON.parse((fetch.mock.calls[0][1] as RequestInit).body as string);
    expect(body.user_id).toBe("org_abc");
    expect(fetch.mock.calls[0][0]).toContain(COMPOSIO_GSC.searchAnalytics);
  });
});

describe("fake google", () => {
  it("returns gsc rows", async () => {
    const rows = await createFakeGsc().searchAnalyticsQuery(
      { siteUrl: "x", startDate: "a", endDate: "b" },
      { orgId: "o" },
    );
    expect(rows.length).toBe(1);
  });
  it("returns ga4 ai-ish source", async () => {
    const rows = await createFakeGa4().runReport(
      { propertyId: "1", dateRanges: [{ startDate: "2026-01-01", endDate: "2026-01-02" }] },
      { orgId: "o" },
    );
    expect(rows[0].sessionSource).toContain("openai");
  });
});
