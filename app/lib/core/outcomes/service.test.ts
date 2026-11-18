import { describe, expect, it, vi } from "vitest";
import { armAppliedOutcomes, measureDueOutcomes, outcomeWindowFor, type OutcomeStore } from "./service";

const change = { id: "c1", org_id: "org", site_id: "s1", target_url: "https://site.test/page", status: "applied", created_at: "2026-01-10T12:00:00Z", field: "title", reason: null, idempotency_key: "k" };
function store(overrides: Partial<OutcomeStore> = {}): OutcomeStore {
  return { due: vi.fn().mockResolvedValue([]), record: vi.fn().mockResolvedValue(undefined), appliedChangesWithoutOutcome: vi.fn().mockResolvedValue([]), arm: vi.fn().mockResolvedValue(undefined), ...overrides };
}
describe("outcome service", () => {
  it("uses seven-day windows and waits through the GSC lag", () => {
    const row = outcomeWindowFor(change);
    expect([row.before_start, row.before_end, row.after_start, row.after_end]).toEqual(["2026-01-03", "2026-01-09", "2026-01-11", "2026-01-17"]);
    expect(row.due_at).toBe("2026-01-21T00:00:00.000Z");
  });
  it("arms each applied change", async () => {
    const db = store({ appliedChangesWithoutOutcome: vi.fn().mockResolvedValue([change]) });
    expect(await armAppliedOutcomes(db)).toBe(1);
    expect(db.arm).toHaveBeenCalledTimes(1);
  });
  it("does not read or record before due time", async () => {
    const db = store(); const gsc = { aggregatePageClicks: vi.fn() };
    expect(await measureDueOutcomes(db, gsc, new Date("2026-01-20T00:00:00Z"))).toBe(0);
    expect(gsc.aggregatePageClicks).not.toHaveBeenCalled();
  });
  it("records once per due, unmeasured row and returns a null-data verdict", async () => {
    const row = { ...outcomeWindowFor(change), before_value: null, after_value: null, verdict: null };
    const db = store({ due: vi.fn().mockResolvedValue([row]) }); const gsc = { aggregatePageClicks: vi.fn().mockResolvedValue(null) };
    expect(await measureDueOutcomes(db, gsc, new Date("2026-01-22T00:00:00Z"))).toBe(1);
    expect(db.record).toHaveBeenCalledWith(expect.objectContaining({ verdict: "not_measurable" }));
    expect(await measureDueOutcomes(store({ due: vi.fn().mockResolvedValue([{ ...row, verdict: "not_measurable" }]) }), gsc)).toBe(0);
  });
});
