import { describe, expect, it } from "vitest";
import { alreadySentCriticalAlert } from "./critical-dedupe";

describe("critical alert 24-hour dedupe", () => {
  const now = new Date("2026-11-27T12:00:00Z");
  const alerts = [{ created_at: "2026-11-27T01:00:00Z", payload: { code: "unexpected_noindex", targetUrl: "https://x.test/a" } }];
  it("deduplicates only the same alert and page inside 24 hours", () => {
    expect(alreadySentCriticalAlert(alerts, "unexpected_noindex", "https://x.test/a", now)).toBe(true);
    expect(alreadySentCriticalAlert(alerts, "uptime", "https://x.test/a", now)).toBe(false);
    expect(alreadySentCriticalAlert(alerts, "unexpected_noindex", "https://x.test/b", now)).toBe(false);
    expect(alreadySentCriticalAlert([{ ...alerts[0]!, created_at: "2026-11-26T11:00:00Z" }], "unexpected_noindex", "https://x.test/a", now)).toBe(false);
  });
});
