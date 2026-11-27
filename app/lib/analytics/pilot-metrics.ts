export function experimentCompletionRate(completed: number, visitors: number): string {
  if (!Number.isFinite(completed) || !Number.isFinite(visitors) || visitors <= 0) return "0.0%";
  return `${(100 * Math.max(0, completed) / visitors).toFixed(1)}%`;
}
