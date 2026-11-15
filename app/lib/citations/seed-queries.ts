import type { PaaRow } from "@/lib/core/paa/grouping";

export function seedQueriesFromGsc(rows: { query: string; clicks?: number }[], limit = 20): string[] {
  return rows
    .sort((a, b) => (b.clicks ?? 0) - (a.clicks ?? 0))
    .map((r) => r.query.trim())
    .filter(Boolean)
    .slice(0, limit);
}

export function seedQueriesFromPaa(rows: PaaRow[], limit = 15): string[] {
  const buying = rows.filter((r) => r.intent === "commercial" || r.intent === "comparison");
  const pool = buying.length ? buying : rows;
  return [...new Set(pool.map((r) => r.question))].slice(0, limit);
}

export function mergeSeeds(...lists: string[][]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    for (const q of list) {
      const k = q.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        out.push(q);
      }
    }
  }
  return out;
}
