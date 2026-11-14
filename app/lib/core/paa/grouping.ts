export function slugify(q: string): string {
  return q.normalize("NFKD").toLowerCase().replace(/[^a-z0-9\s-]/g, "").trim().replace(/[\s_]+/g, "-").slice(0, 70).replace(/-+$/,"");
}
export function classifyIntent(q: string): string {
  const ql = q.toLowerCase();
  if (/\b(vs|versus|difference between|or)\b/.test(ql)) return "comparison";
  if (/\b(best|top|recommend|alternative)\b/.test(ql)) return "commercial";
  if (/\b(how to|how do|how can|how much|when should|steps)\b/.test(ql)) return "instructional";
  if (/\b(what is|what does|why|definition|meaning)\b/.test(ql)) return "informational";
  return "informational";
}
export function clusterKey(q: string): string {
  const stop = new Set(["what","why","how","is","the","a","an","do","in","for","to","can","you","and","with"]);
  const keep = q.toLowerCase().replace(/[^\w\s]/g," ").split(/\s+/).filter(w => w && !stop.has(w));
  return keep.slice(0,2).join(" ") || q.slice(0,30);
}
export type PaaRow = { question: string; seed: string; parent: string | null; depth: number; cluster: string; intent: string };
export function pagesFromQuestions(rows: PaaRow[]) {
  const by: Record<string, { title: string; path: string; intent: string; questions: number; faqs: string[] }> = {};
  for (const r of rows) {
    const c = r.cluster;
    if (!by[c]) by[c] = { title: c.replace(/\b\w/g, s => s.toUpperCase()), path: "/" + slugify(c), intent: r.intent, questions: 0, faqs: [] };
    by[c].questions += 1;
    if (r.depth > 0) by[c].faqs.push(r.question);
  }
  return Object.values(by).sort((a,b) => b.questions - a.questions).map((p,i) => ({ ...p, priority: i+1, schema: "FAQPage" }));
}
