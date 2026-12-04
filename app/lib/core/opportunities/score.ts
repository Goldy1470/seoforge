export type OpportunityItem = {
  type: string;
  target: string;
  impact: number;
  effort: number;
  sources?: string[];
  evidence?: Record<string, unknown>;
  score?: number;
};

export function dedupeScore(items: OpportunityItem[]): OpportunityItem[] {
  const best = new Map<string, OpportunityItem>();
  for (const it of items) {
    const key = `${it.type}|${it.target}`;
    it.sources = [...new Set((it.sources ?? []).map((s) => (s === "crawler" ? "crawl" : s)))].sort();
    it.score = Math.round((it.impact / Math.max(it.effort, 0.5)) * 100) / 100;
    it.evidence = it.evidence ?? {};
    const prev = best.get(key);
    if (!prev || (it.score ?? 0) > (prev.score ?? 0)) best.set(key, it);
  }
  return [...best.values()].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
}
