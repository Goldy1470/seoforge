import { describe, expect, it, vi } from "vitest";
import { canRunNow, isoWeekKey, selectSchedulableSites, triggerWeeklySites, WEEKLY_FANOUT_CONCURRENCY } from "./scheduling";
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
  it("keeps past-due orgs in the weekly run (report-only) and drops cancelled ones", () => {
    const pair = [
      { id: "p", org_id: "late", status: "active", settings: {} },
      { id: "x", org_id: "gone", status: "active", settings: {} },
    ];
    const subs = [{ org_id: "late", status: "past_due" }, { org_id: "gone", status: "cancelled" }];
    expect(selectSchedulableSites(pair, subs).map((s) => s.id)).toEqual(["p"]);
  });
  it("uses a stable site-week idempotency key", async () => {
    const trigger = vi.fn().mockResolvedValue(undefined);
    const result = await triggerWeeklySites({ sites, subscriptions: [{ org_id: "paid", status: "active" }], date: new Date("2026-01-01T12:00:00Z"), trigger });
    expect(result).toEqual({ triggered: 1, skipped: 3 }); expect(trigger).toHaveBeenCalledWith(sites[0], "a:2026-W01");
  });
  it("fans out 500 sites without exceeding the bounded trigger concurrency", async () => {
    const many = Array.from({ length: 500 }, (_, index) => ({ id: `site-${index}`, org_id: "paid", status: "active", settings: {} }));
    let active = 0;
    let peak = 0;
    const trigger = async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active -= 1;
    };
    const result = await triggerWeeklySites({ sites: many, subscriptions: [{ org_id: "paid", status: "active" }], date: new Date("2026-11-26T00:00:00Z"), trigger });
    expect(result).toEqual({ triggered: 500, skipped: 0 });
    expect(peak).toBe(WEEKLY_FANOUT_CONCURRENCY);
  });
  it("rate limits manual runs per site", () => {
    const now = new Date("2026-01-01T12:00:00Z");
    expect(canRunNow("2026-01-01T11:50:00Z", now)).toBe(false);
    expect(canRunNow("2026-01-01T11:40:00Z", now)).toBe(true);
  });
});
