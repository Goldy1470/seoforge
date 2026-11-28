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
  it("measures configured GA4 key events on the same page and before/after windows", async () => {
    const row = { ...outcomeWindowFor(change), before_value: 8, after_value: 12, verdict: null };
    const db = store({ due: vi.fn().mockResolvedValue([row]) });
    const ga4 = { aggregateLandingPageEvents: vi.fn().mockResolvedValueOnce({ generate_lead: 1 }).mockResolvedValueOnce({ generate_lead: 3 }) };
    await measureDueOutcomes(db, { aggregatePageClicks: vi.fn().mockResolvedValue(10) }, new Date("2026-01-22T00:00:00Z"), {
      reader: ga4, configFor: vi.fn().mockResolvedValue({ propertyId: "12345", events: ["generate_lead"] }),
    }, change.site_id);
    expect(db.due).toHaveBeenCalledWith("2026-01-22T00:00:00.000Z", change.site_id);
    expect(ga4.aggregateLandingPageEvents).toHaveBeenNthCalledWith(1, expect.objectContaining({ page: change.target_url, startDate: row.before_start, endDate: row.before_end }));
    expect(ga4.aggregateLandingPageEvents).toHaveBeenNthCalledWith(2, expect.objectContaining({ page: change.target_url, startDate: row.after_start, endDate: row.after_end }));
    expect(db.record).toHaveBeenCalledWith(expect.objectContaining({ ga4_before_values: { generate_lead: 1 }, ga4_after_values: { generate_lead: 3 }, ga4_event_names: ["generate_lead"] }));
  });
  it("caps due measurements per invocation and leaves the remaining rows for the next run", async () => {
    const rows = [0, 1, 2].map((n) => ({ ...outcomeWindowFor({ ...change, id: `c${n}` }), before_value: null, after_value: null, verdict: null }));
    const db = store({ due: vi.fn().mockResolvedValue(rows) });
    expect(await measureDueOutcomes(db, { aggregatePageClicks: vi.fn().mockResolvedValue(null) }, new Date("2026-01-22T00:00:00Z"), undefined, change.site_id, 2)).toBe(2);
    expect(db.record).toHaveBeenCalledTimes(2);
  });
  it("records the GSC outcome when the optional GA4 provider is unavailable without writing fake zeroes", async () => {
    const row = { ...outcomeWindowFor(change), before_value: null, after_value: null, verdict: null };
    const db = store({ due: vi.fn().mockResolvedValue([row]) });
    await measureDueOutcomes(db, { aggregatePageClicks: vi.fn().mockResolvedValue(7) }, new Date("2026-01-22T00:00:00Z"), {
      reader: { aggregateLandingPageEvents: vi.fn().mockRejectedValue(new Error("grant expired")) },
      configFor: vi.fn().mockResolvedValue({ propertyId: "12345", events: ["generate_lead"] }),
    });
    expect(db.record).toHaveBeenCalledWith(expect.objectContaining({ before_value: 7, after_value: 7, ga4_before_values: null, ga4_after_values: null }));
  });
});
