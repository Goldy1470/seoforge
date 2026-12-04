import type { AuditContext } from "./context";

export function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && typeof (value as { name?: string }).name === "string") {
    return (value as { name: string }).name;
  }
  return "";
}

export function jsonLd($: AuditContext["$"]): { nodes: Record<string, unknown>[]; total: number; valid: number } {
  const nodes: Record<string, unknown>[] = [];
  let total = 0;
  let valid = 0;
  $('script[type="application/ld+json"]').each((_, el) => {
    total += 1;
    const raw = $(el).text();
    try {
      const parsed = JSON.parse(raw) as unknown;
      valid += 1;
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (!item || typeof item !== "object") continue;
        const graph = (item as { "@graph"?: unknown })["@graph"];
        if (Array.isArray(graph)) {
          for (const n of graph) if (n && typeof n === "object") nodes.push(n as Record<string, unknown>);
        } else nodes.push(item as Record<string, unknown>);
      }
    } catch {
      /* skip */
    }
  });
  return { nodes, total, valid };
}

export function typesOf(node: Record<string, unknown> | null | undefined): string[] {
  const t = node?.["@type"];
  if (!t) return [];
  const types = Array.isArray(t) ? t : [t];
  return types.filter((x): x is string => typeof x === "string").map((x) => x.toLowerCase());
}

export function classifyLinks(ctx: AuditContext): { internal: string[]; external: string[] } {
  const host = new URL(ctx.url).host;
  const internal: string[] = [];
  const external: string[] = [];
  ctx.$("a[href]").each((_, el) => {
    const href = (ctx.$(el).attr("href") || "").trim();
    if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:") || href.startsWith("javascript:")) return;
    let u: URL;
    try {
      u = new URL(href, ctx.url);
    } catch {
      return;
    }
    if (!["http:", "https:"].includes(u.protocol) || !u.host) return;
    if (u.host === host) internal.push(u.host);
    else external.push(u.host);
  });
  return { internal, external };
}

export function metaContent($: AuditContext["$"], key: string): string | null {
  const el = $(`meta[name="${key}"], meta[property="${key}"]`).first();
  if (!el.length) return null;
  const value = el.attr("content");
  return typeof value === "string" ? value.trim() : null;
}

function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const stripped = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  const groups = stripped.match(/[aeiouy]{1,2}/g);
  return groups?.length || 1;
}

export function fleschReadingEase(text: string): number | null {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length < 30) return null;
  const sentences = text.match(/[.!?]+(?:\s|$)/g)?.length || 1;
  const syllables = words.reduce((sum, w) => sum + countSyllables(w), 0);
  return 206.835 - 1.015 * (words.length / sentences) - 84.6 * (syllables / words.length);
}

export function countPhrases(text: string, phrases: string[]): number {
  const lower = text.toLowerCase();
  let count = 0;
  for (const phrase of phrases) {
    const p = phrase.toLowerCase();
    if (!p) continue;
    let start = 0;
    while (true) {
      const idx = lower.indexOf(p, start);
      if (idx === -1) break;
      count += 1;
      start = idx + p.length;
    }
  }
  return count;
}

export function robotsGroups(robots_txt: string | null): { agents: string[]; disallow_all: boolean; allow_all: boolean }[] {
  const groups: { agents: string[]; disallow_all: boolean; allow_all: boolean }[] = [];
  let current: { agents: string[]; disallow_all: boolean; allow_all: boolean } | null = null;
  let agentLine = false;
  for (const rawLine of String(robots_txt ?? "").split(/\r?\n/)) {
    const line = rawLine.split("#")[0].trim();
    if (!line || !line.includes(":")) continue;
    const [field, ...rest] = line.split(":");
    const f = field.trim().toLowerCase();
    const value = rest.join(":").trim();
    if (f === "user-agent") {
      if (!current || !agentLine) {
        current = { agents: [], disallow_all: false, allow_all: false };
        groups.push(current);
      }
      const agent = value.toLowerCase();
      const m = agent.match(/^[a-z_-]+/);
      current.agents.push(m ? m[0] : agent);
      agentLine = true;
    } else {
      agentLine = false;
      if (current && value === "/") {
        if (f === "disallow") current.disallow_all = true;
        if (f === "allow") current.allow_all = true;
      }
    }
  }
  return groups;
}

const AUTHORITY_PATTERNS = [
  /(^|\.)edu$/i, /(^|\.)gov$/i, /(^|\.)wikipedia\.org$/i, /(^|\.)who\.int$/i,
  /(^|\.)nih\.gov$/i, /ncbi\.nlm\.nih\.gov$/i, /(^|\.)nature\.com$/i,
  /sciencedirect\.com$/i, /(^|\.)doi\.org$/i, /arxiv\.org$/i,
  /(^|\.)nytimes\.com$/i, /(^|\.)washingtonpost\.com$/i, /(^|\.)bloomberg\.com$/i,
  /(^|\.)reuters\.com$/i, /(^|\.)ft\.com$/i, /(^|\.)bbc\.(com|co\.uk)$/i,
];

export function isAuthorityHost(host: string): boolean {
  return AUTHORITY_PATTERNS.some((re) => re.test(host));
}

export function collectDates(ctx: AuditContext): number[] {
  const out: number[] = [];
  const push = (value: unknown) => {
    if (typeof value !== "string" || !value.trim()) return;
    const v = value.trim();
    const iso = Date.parse(v.replace("Z", "+00:00"));
    if (!Number.isNaN(iso)) {
      out.push(iso / 1000);
      return;
    }
    const rfc = Date.parse(v);
    if (!Number.isNaN(rfc)) out.push(rfc / 1000);
  };
  for (const node of jsonLd(ctx.$).nodes) {
    push(node.datePublished);
    push(node.dateModified);
  }
  ctx.$("time[datetime]").each((_, el) => push(ctx.$(el).attr("datetime")));
  push(metaContent(ctx.$, "article:published_time"));
  push(metaContent(ctx.$, "article:modified_time"));
  return out;
}

export function round2(value: number): number {
  return Math.round((value + 0) * 100) / 100;
}
