import { describe, expect, it, vi } from "vitest";
import { classifyGa4Referral, formatGa4ConversionLine, readGa4Conversions } from "./index";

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
});
