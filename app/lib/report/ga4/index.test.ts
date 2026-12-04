import { describe, expect, it, vi } from "vitest";
import { classifyGa4Referral, formatGa4ConversionLine, formatGa4OutcomeLines, readGa4Conversions, readGa4LandingPageEvents } from "./index";

describe("GA4 reporting", () => {
  it("classifies organic and AI referral traffic by channel and official source hosts", () => {
    expect(classifyGa4Referral("google", "organic")).toBe("organic_search");
    expect(classifyGa4Referral("chatgpt.com", "referral")).toBe("ai_referral");
    expect(classifyGa4Referral("example.com", "referral")).toBe("other");
  });
  it("aligns before and after windows and suppresses low sample counts", async () => {
    const runReport = vi.fn().mockResolvedValue([{ eventName: "generate_lead", sessionSource: "google", sessionMedium: "organic", sessions: 4, eventCount: 2 }]);
    const result = await readGa4Conversions({ analytics: { runReport, getMetadata: vi.fn() }, orgId: "org", propertyId: "12345", events: ["generate_lead"], now: new Date("2026-11-27T00:00:00Z") });
    expect(runReport).toHaveBeenCalledTimes(4);
    expect(new Set(runReport.mock.calls.map((call) => JSON.stringify(call[0].dateRanges))).size).toBe(2);
    expect(result.current).toBeNull();
  });
  it("explains missing connection and reports zero values clearly", () => {
    expect(formatGa4ConversionLine({ connected: false, summary: { current: null, previous: null, events: [], currentSessions: 0, previousSessions: 0 } })).toContain("isn't connected");
  });
  it("reads events for the exact page and explicit date window, suppressing small samples", async () => {
    const runReport = vi.fn()
      .mockResolvedValueOnce([{ landingPagePlusQueryString: "/contact", sessionSource: "google", sessionMedium: "organic", sessions: 12 }])
      .mockResolvedValueOnce([{ landingPagePlusQueryString: "/contact", eventName: "generate_lead", sessionSource: "google", sessionMedium: "organic", eventCount: 3 }]);
    const analytics = { runReport, getMetadata: vi.fn() };
    await expect(readGa4LandingPageEvents({ analytics, orgId: "org", propertyId: "12345", events: ["generate_lead"], page: "https://site.test/contact", startDate: "2026-01-01", endDate: "2026-01-07" }))
      .resolves.toEqual({ generate_lead: 3 });
    expect(runReport.mock.calls[0]?.[0].dateRanges).toEqual([{ startDate: "2026-01-01", endDate: "2026-01-07" }]);

    const smallSample = vi.fn().mockResolvedValueOnce([{ landingPagePlusQueryString: "/contact", sessionSource: "google", sessionMedium: "organic", sessions: 9 }]).mockResolvedValueOnce([]);
    await expect(readGa4LandingPageEvents({ analytics: { runReport: smallSample, getMetadata: vi.fn() }, orgId: "org", propertyId: "12345", events: ["generate_lead"], page: "/contact", startDate: "2026-01-01", endDate: "2026-01-07" }))
      .resolves.toBeNull();
  });
  it("reports matured click and event movements without implying causation", () => {
    expect(formatGa4OutcomeLines({ outcomes: [{ targetUrl: "/contact", field: "title", beforeClicks: 10, afterClicks: 14,
      events: ["generate_lead"], beforeEvents: { generate_lead: 2 }, afterEvents: { generate_lead: 4 } }] })[0])
      .toContain("clicks 10 → 14; key events generate_lead 2 → 4");
  });
});
