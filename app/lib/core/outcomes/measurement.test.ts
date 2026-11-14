import { describe, expect, it } from "vitest";
import { deriveOutcome, positionVerdict, windowEndingBefore, windowStartingAfter } from "./measurement";
const d = (s: string) => new Date(s+"T00:00:00Z");
it("outcomes", () => { expect(windowEndingBefore(d("2026-10-10"))).toEqual(["2026-10-03","2026-10-09"]); expect(windowStartingAfter(d("2026-10-10"))).toEqual(["2026-10-11","2026-10-17"]); expect(deriveOutcome([{before:100,after:120}])).toBe("improved"); expect(deriveOutcome([{before:100,after:105}])).toBe("no_meaningful_change"); expect(positionVerdict(8.2,7.4)).toBe("improved"); });
