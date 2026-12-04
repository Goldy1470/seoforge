import type { ReportFix } from "./types";

type SignalRow = {
  key: string;
  label?: string;
  status: string;
  impactTier?: string;
  evidence?: Record<string, unknown>;
};

const REC: Record<string, string> = {
  title_length: "Set a unique title (~50–60 chars) with primary topic near the start.",
  meta_description: "Write a clear meta description (120–160 chars) with a plain-language benefit.",
  canonical_present: "Add <link rel=\"canonical\" href=\"...\"> to the preferred URL.",
  h1_present: "Ensure exactly one H1 describes the page topic.",
  robots_meta: "Avoid accidental noindex; allow indexing unless the page is private.",
};

export function fixesFromSignals(rows: SignalRow[], clickPath: (topic: "title" | "description" | "schema" | "robots") => string): ReportFix[] {
  const tierWeight: Record<string, number> = { high: 3, medium: 2, low: 1 };
  const fixes: ReportFix[] = [];
  for (const row of rows) {
    if (row.status !== "warn" && row.status !== "fail") continue;
    const rec = REC[row.key] ?? `Review signal "${row.label ?? row.key}" and align with Rankra rubric.`;
    const topic =
      row.key.includes("title") ? "title" : row.key.includes("meta") || row.key.includes("description") ? "description" : row.key.includes("robot") ? "robots" : "schema";
    fixes.push({
      priority: tierWeight[row.impactTier ?? "medium"] ?? 2,
      signalKey: row.key,
      label: row.label ?? row.key,
      status: row.status as "warn" | "fail",
      recommendation: rec,
      copyPaste: typeof row.evidence?.suggested === "string" ? row.evidence.suggested : undefined,
      clickPath: clickPath(topic),
    });
  }
  return fixes.sort((a, b) => b.priority - a.priority);
}
