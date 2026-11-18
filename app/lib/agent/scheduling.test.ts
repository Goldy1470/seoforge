import { describe, expect, it, vi } from "vitest";
import { canRunNow, isoWeekKey, selectSchedulableSites, triggerWeeklySites } from "./scheduling";
const sites = [
  { id: "a", org_id: "paid", status: "active", settings: {} },
  { id: "b", org_id: "paid", status: "active", settings: { kill_switch: true } },
  { id: "c", org_id: "free", status: "active", settings: {} },
  { id: "d", org_id: "paid", status: "paused", settings: {} },
];
describe("weekly scheduling", () => {
  it("builds stable ISO week keys", () => { expect(isoWeekKey(new Date("2026-01-01T12:00:00Z"))).toBe("2026-W01"); });
  it("skips inactive, kill-switched, and unsubscribed sites", () => {
    expect(selectSchedulableSites(sites, [{ org_id: "paid", status: "active" }]).map((s) => s.id)).toEqual(["a"]);
  });
  it("uses a stable site-week idempotency key", async () => {
    const trigger = vi.fn().mockResolvedValue(undefined);
    const result = await triggerWeeklySites({ sites, subscriptions: [{ org_id: "paid", status: "active" }], date: new Date("2026-01-01T12:00:00Z"), trigger });
    expect(result).toEqual({ triggered: 1, skipped: 3 }); expect(trigger).toHaveBeenCalledWith(sites[0], "a:2026-W01");
  });
  it("rate limits manual runs per site", () => {
    const now = new Date("2026-01-01T12:00:00Z");
    expect(canRunNow("2026-01-01T11:50:00Z", now)).toBe(false);
    expect(canRunNow("2026-01-01T11:40:00Z", now)).toBe(true);
  });
});
