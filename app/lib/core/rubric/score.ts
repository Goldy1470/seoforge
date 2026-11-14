import type { RubricCategory } from "./meta";
import { CATEGORIES, SIGNALS_BY_KEY } from "./meta";

export type SignalStatus = "pass" | "warn" | "fail" | "na";
export type SignalVerdict = {
  status: SignalStatus;
  score: number | null;
  evidence: Record<string, unknown>;
};

export type SignalResultRow = {
  key: string;
  status: SignalStatus;
  score: number | null;
  evidence: Record<string, unknown>;
};

export type RubricEvaluator = { key: string; evaluate: (ctx: import("./context").AuditContext) => SignalVerdict };

export function scoreAudit(results: SignalResultRow[]): {
  total_score: number | null;
  category_scores: Record<string, { score: number | null; evaluated: number; total: number }>;
} {
  const byKey = Object.fromEntries(results.map((r) => [r.key, r]));
  const categoryScores: Record<string, { score: number | null; evaluated: number; total: number }> = {};
  let weightSum = 0;
  let weightedSum = 0;

  for (const cat of CATEGORIES) {
    const catKeys = Object.values(SIGNALS_BY_KEY)
      .filter((s) => s.category === cat.key)
      .map((s) => s.key);
    const evaluated = catKeys.filter((k) => {
      const row = byKey[k];
      return row && row.status !== "na" && typeof row.score === "number";
    });
    if (!evaluated.length) {
      categoryScores[cat.key] = { score: null, evaluated: 0, total: catKeys.length };
      continue;
    }
    const scores = evaluated.map((k) => byKey[k]!.score as number);
    const score = scores.reduce((a, b) => a + b, 0) / scores.length;
    categoryScores[cat.key] = { score, evaluated: evaluated.length, total: catKeys.length };
    weightSum += cat.weight;
    weightedSum += cat.weight * score;
  }

  return {
    total_score: weightSum > 0 ? weightedSum / weightSum : null,
    category_scores: categoryScores,
  };
}
