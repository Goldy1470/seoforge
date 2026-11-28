import { describe, it, expect, vi } from "vitest";
import { createComposioGa4, createComposioGsc } from "./composio";
import { COMPOSIO_GA4, COMPOSIO_GSC } from "./composio-actions";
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

describe("composio GA4 discovery", () => {
  it("lists account properties and configured key events for the org account", async () => {
    const responses = [
      new Response(JSON.stringify({ data: { accountSummaries: [{ propertySummaries: [
        { property: "properties/12345", displayName: "Main site" }, { property: "properties/ua-legacy", displayName: "Legacy" },
      ] }] } })),
      new Response(JSON.stringify({ data: { keyEvents: [{ eventName: "generate_lead" }, { eventName: "purchase" }] } })),
    ];
    const fetch = vi.fn(async () => responses.shift()!);
    const ga4 = createComposioGa4({ apiKey: "k", fetch: fetch as unknown as typeof globalThis.fetch });
    await expect(ga4.listProperties({ orgId: "org_a" })).resolves.toEqual([{ propertyId: "12345", displayName: "Main site" }]);
    await expect(ga4.listKeyEvents("12345", { orgId: "org_a" })).resolves.toEqual(["generate_lead", "purchase"]);
    expect(fetch.mock.calls[0]?.[0]).toContain(COMPOSIO_GA4.listAccountSummaries);
    expect(fetch.mock.calls[1]?.[0]).toContain(COMPOSIO_GA4.listKeyEvents);
    expect(JSON.parse((fetch.mock.calls[1]?.[1] as RequestInit).body as string)).toEqual({ user_id: "org_a", arguments: { parent: "properties/12345", pageSize: 100 } });
  });
});
