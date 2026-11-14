import rubric from "../data/rubric.json";

export type RubricCategory = (typeof rubric.categories)[number];
export type RubricSignalMeta = (typeof rubric.signals)[number];

export const RUBRIC_VERSION = rubric.version;
export const CATEGORIES: RubricCategory[] = rubric.categories;
export const TOTAL_SIGNALS = rubric.totalSignals;
export const SIGNALS_BY_KEY: Record<string, RubricSignalMeta> = Object.fromEntries(
  rubric.signals.map((s) => [s.key, s]),
);

export function describeSignal(key: string): RubricSignalMeta | null {
  return SIGNALS_BY_KEY[key] ?? null;
}

export const DEFERRED_SIGNAL_KEYS = [
  "direct-answer", "bluf-answer", "query-coverage", "sub-query-coverage",
  "entity-coverage", "info-density", "mega-page-coverage", "definitions",
  "technical-terms", "case-study-evidence", "author-credentials",
  "byline-depth", "press-mentions", "brand-entity",
] as const;
