import type { AuditContext } from "./context";
import type { RubricEvaluator, SignalResultRow, SignalVerdict } from "./score";
import { signalRegistry } from "./signals";

export function runSignals(ctx: AuditContext, signals: RubricEvaluator[] = signalRegistry): SignalResultRow[] {
  const results: SignalResultRow[] = [];
  for (const signal of signals) {
    const key = signal.key;
    try {
      const verdict: SignalVerdict = signal.evaluate(ctx) ?? { status: "na", score: null, evidence: {} };
      results.push({
        key,
        status: verdict.status,
        score: verdict.score ?? null,
        evidence: verdict.evidence ?? {},
      });
    } catch (err) {
      results.push({
        key,
        status: "na",
        score: null,
        evidence: { error: String(err).slice(0, 300) },
      });
    }
  }
  return results;
}
