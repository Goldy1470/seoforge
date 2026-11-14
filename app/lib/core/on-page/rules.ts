/** Six on-page rules — ported from legacy/seoforge/onpage.py */
export const TITLE_MAX = 60;
export const META_MAX = 155;
const QUESTION = /^(what|why|how|when|which|who|whom|whose|where|is|are|was|were|can|could|do|does|did|should|will|would)\b|[\?$]/i;
const GENERIC_ANCHOR = /^(click here|read more|learn more|here|this|more|link|details|info)$/i;
const DIFF = new Set(["free","guarantee","days","price","pricing","fast","speed","proof","why","save","affordable","cheap","results","certified","trusted","expert","years","clients","rating","demo","book","compare"]);
export type RuleFinding = { rule: string; level: "ok" | "warn" | "skip"; detail: string };
function tok(s: string) { return new Set((s||"").toLowerCase().match(/[a-z0-9]+/g) ?? []); }
function recall(a: Set<string>, b: Set<string>) { return [...a].filter(x=>b.has(x)).length / Math.max(a.size,1); }

export function ruleTitle(title: string, query = ""): RuleFinding[] {
  if (!title) return [{ rule: "1-title", level: "warn", detail: "no title tag at all" }];
  const out: RuleFinding[] = [];
  if (title.length > TITLE_MAX) out.push({ rule: "1-title", level: "warn", detail: `${title.length} chars - cut past ${TITLE_MAX} will be hidden; shorten while keeping the search phrase` });
  else if (title.length < 30) out.push({ rule: "1-title", level: "warn", detail: "too thin - room to add the phrase + a differentiator" });
  if (query) {
    const q = tok(query), t = tok(title);
    const r = recall(q, t);
    if (r < 0.6) out.push({ rule: "1-title", level: "warn", detail: `phrase mismatch: shares ${Math.trunc(r*100)}% of '${query}' words - title must match how people phrase the search` });
    else out.push({ rule: "1-title", level: "ok", detail: `covers '${query}' (${Math.trunc(r*100)}%)` });
    if (![...q].some(w => tok(title.slice(0,15)).has(w))) out.push({ rule: "1-title", level: "warn", detail: "search phrase not leading - move it to the front" });
  }
  return out;
}
export function ruleMeta(meta: string, title: string): RuleFinding[] {
  if (!meta) return [{ rule: "2-meta", level: "warn", detail: "no meta description - Google invents one and it won't say why you win" }];
  const out: RuleFinding[] = [];
  if (meta.length > META_MAX) out.push({ rule: "2-meta", level: "warn", detail: `${meta.length} chars - cut at ~${META_MAX}; frontload the differentiator` });
  else if (meta.length < 70) out.push({ rule: "2-meta", level: "warn", detail: "too short to sell the 'why us' - use the space" });
  const overlap = recall(tok(title), tok(meta));
  const hasDiff = [...tok(meta)].some(t => DIFF.has(t));
  if (hasDiff) out.push({ rule: "2-meta", level: "ok", detail: "says why it beats the results above (differentiator present)" });
  else if (overlap > 0.7) out.push({ rule: "2-meta", level: "warn", detail: "echoes the title - add why it beats the pages above (number, price, guarantee, speed, proof)" });
  else out.push({ rule: "2-meta", level: "ok", detail: "differs from title - has room for a differentiator" });
  return out;
}
export function ruleHeadings(headings: string[] | null): RuleFinding[] {
  if (headings === null) return [{ rule: "3-headings", level: "skip", detail: "captured before v0.6 - recrawl to audit headings" }];
  if (!headings.length) return [{ rule: "3-headings", level: "warn", detail: "no h2/h3 - wall of text; headings ask the question, details follow" }];
  const nonQ = headings.filter(h => !QUESTION.test(h));
  if (nonQ.length) return [{ rule: "3-headings", level: "warn", detail: `${nonQ.length}/${headings.length} not in the customer's question form, first: "${nonQ[0].slice(0,50)}" - phrase headings as the questions people search` }];
  const longH = headings.filter(h => h.length > 70);
  if (longH.length) return [{ rule: "3-headings", level: "warn", detail: `heading over 70 chars: "${longH[0].slice(0,60)}"` }];
  return [{ rule: "3-headings", level: "ok", detail: `all ${headings.length} headings are question-shaped` }];
}
export function ruleFirst(firstText: string | null, h1 = "", query = ""): RuleFinding[] {
  if (firstText === null) return [{ rule: "4-first-sentence", level: "skip", detail: "captured before v0.6 - recrawl to audit" }];
  const q = tok(query).size ? tok(query) : tok(h1);
  if (!q.size) return [{ rule: "4-first-sentence", level: "skip", detail: "no target phrase known (gsc or h1)" }];
  const r = recall(q, tok((firstText||"").slice(0,280)));
  return r >= 0.5
    ? [{ rule: "4-first-sentence", level: "ok", detail: `answers straight away (${Math.trunc(r*100)}% of '${query||h1}' in the first words)` }]
    : [{ rule: "4-first-sentence", level: "warn", detail: `answer not in the opening words (${Math.trunc(r*100)}% coverage of '${query||h1}') - answer immediately, then details` }];
}
export function ruleImages(missingAlt?: number | null) {
  return !missingAlt
    ? [{ rule: "5-images", level: "ok", detail: "alt text present on captured images" }]
    : [{ rule: "5-images", level: "warn", detail: `${missingAlt} images without alt - describe what is in the photo (subject + what is happening), not keywords` }];
}
export function anchorFindings(anchor: string, targetTitle: string): RuleFinding[] {
  const a = (anchor||"").trim(), title = (targetTitle||"").trim();
  if (!a) return [{ rule: "6-internal-links", level: "warn", detail: "empty anchor text" }];
  if (GENERIC_ANCHOR.test(a.toLowerCase())) return [{ rule: "6-internal-links", level: "warn", detail: `generic anchor '${a}' - use the target's title instead` }];
  if (!title) return [];
  if (recall(tok(a), tok(title)) < 0.4) return [{ rule: "6-internal-links", level: "warn", detail: `anchor '${a.slice(0,40)}' vs title '${title.slice(0,40)}' - anchor text should match the destination title` }];
  return [{ rule: "6-internal-links", level: "ok", detail: "anchor matches destination title" }];
}
