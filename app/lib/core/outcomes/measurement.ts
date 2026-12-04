export const MEASUREMENT_WINDOW_DAYS = 7;
export const VALIDATION_WAIT_DAYS = MEASUREMENT_WINDOW_DAYS + 1;
export const MEANINGFUL_CHANGE_RATIO = 0.05;
export const POSITION_CHANGE = 0.5;
const EPS = Number.EPSILON;

export function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function windowEndingBefore(endExclusive: Date, days = MEASUREMENT_WINDOW_DAYS): [string, string] {
  const to = new Date(endExclusive);
  to.setUTCDate(to.getUTCDate() - 1);
  const from = new Date(to);
  from.setUTCDate(from.getUTCDate() - (days - 1));
  return [utcDay(from), utcDay(to)];
}

export function windowStartingAfter(startExclusive: Date, days = MEASUREMENT_WINDOW_DAYS): [string, string] {
  const from = new Date(startExclusive);
  from.setUTCDate(from.getUTCDate() + 1);
  const to = new Date(from);
  to.setUTCDate(to.getUTCDate() + (days - 1));
  return [utcDay(from), utcDay(to)];
}

export function deriveOutcome(metrics: { before?: number | null; after?: number | null }[]): string {
  const measured = metrics.filter((m) => m.before != null && m.after != null);
  if (!measured.length) return "not_measurable";
  let improved = 0;
  let declined = 0;
  for (const m of measured) {
    const before = Number(m.before);
    const after = Number(m.after);
    const floor = Math.abs(before) * MEANINGFUL_CHANGE_RATIO;
    const threshold = before === 0 ? EPS : floor;
    if (after - before > threshold) improved += 1;
    else if (before - after > threshold) declined += 1;
  }
  if (improved > 0) return "improved";
  if (declined > 0) return "declined";
  return "no_meaningful_change";
}

export function positionVerdict(before: number | null | undefined, after: number | null | undefined, change = POSITION_CHANGE): string {
  if (before == null || after == null) return "not_enough_data";
  const b = Number(before);
  const a = Number(after);
  if (!Number.isFinite(b) || !Number.isFinite(a)) return "not_enough_data";
  if (b - a >= change) return "improved";
  if (a - b >= change) return "declined";
  return "unchanged";
}

export function outcomeFromVerdicts(verdicts: string[]): string | null {
  if (!verdicts.length) return null;
  if (verdicts.includes("improved")) return "improved";
  if (verdicts.includes("declined")) return "declined";
  if (verdicts.every((v) => v === "not_enough_data")) return "not_measurable";
  return "no_meaningful_change";
}
