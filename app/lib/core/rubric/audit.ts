import type { AuditContext } from "./context";
import { DEFERRED_SIGNAL_KEYS, RUBRIC_VERSION, SIGNALS_BY_KEY } from "./meta";
import { runSignals } from "./run";
import { scoreAudit } from "./score";

export function auditPage(ctx: AuditContext, query?: string | null) {
  const results = runSignals(ctx);
  const score = scoreAudit(results);
  const signals = results.map((row) => {
    const descriptor = SIGNALS_BY_KEY[row.key];
    return {
      ...row,
      label: descriptor?.label ?? row.key,
      category: descriptor?.category,
      impactTier: descriptor?.impactTier,
    };
  });
  return {
    version: RUBRIC_VERSION,
    url: ctx.url,
    page: { status: ctx.status_code, words: ctx.word_count, htmlBytes: ctx.html_bytes },
    score,
    signals,
    deferred: [...DEFERRED_SIGNAL_KEYS],
    query: query ?? ctx.query ?? null,
  };
}
