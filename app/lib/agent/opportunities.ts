import { dedupeScore } from "../core/opportunities/score";
import type { OpportunityRow } from "../db/types";
import type { SiteContext } from "./context";
import type { Observation, ObservedPage, ObservationFinding } from "./observe";

export type OpportunityType = "title" | "meta_description" | "alt_text" | "schema" | "internal_link" | "canonical" | "robots_ai" | "llms_txt" | "new_page" | "content_rewrite" | "redirect" | "noindex";
export type OpportunityCandidate = {
  id: string;
  type: OpportunityType;
  target: { pageId: string; kind: ObservedPage["kind"]; url: string; field: string };
  currentValue: string | null;
  evidence: { check: string; detail: string; source: string; metrics: ObservedPage["metrics"]; inputs: { impressions: number | null; position: number | null; clicks: number | null; pageImportance: number } };
  riskTier: "AUTO" | "APPROVAL" | "NEVER";
  effort: number;
  impact: number;
  score: number;
  title: string;
  reason: string;
  firstSeenAt: string;
  lastSeenAt: string;
};

type MappedFinding = { type: OpportunityType; field: string; title: string; riskTier: OpportunityCandidate["riskTier"]; effort: number; baseImpact: number };

function mapFinding(finding: ObservationFinding): MappedFinding | null {
  const check = finding.check.toLowerCase();
  if (check === "robots_meta") return { type: "noindex", field: "robotsMeta", title: "Review an indexing block", riskTier: "APPROVAL", effort: 2, baseImpact: 6 };
  if (check === "1-title" || check.includes("title")) return { type: "title", field: "title", title: "Improve this page title", riskTier: "AUTO", effort: 1, baseImpact: 5 };
  if (check === "2-meta" || check === "meta_description" || check === "meta-description") return { type: "meta_description", field: "metaDescription", title: "Improve this search description", riskTier: "AUTO", effort: 1, baseImpact: 4 };
  if (check === "5-images" || check.includes("alt")) return { type: "alt_text", field: "altText", title: "Add descriptive image text", riskTier: "AUTO", effort: 1.5, baseImpact: 2 };
  if (check === "structured_data" || check.includes("schema")) return { type: "schema", field: "schema", title: "Add structured data", riskTier: "APPROVAL", effort: 3, baseImpact: 3 };
  if (check === "canonical") return { type: "canonical", field: "canonical", title: "Set a canonical URL", riskTier: "APPROVAL", effort: 2, baseImpact: 4 };
  if (check === "robots_txt" || check.includes("robots_ai")) return { type: "robots_ai", field: "robots.txt", title: "Review crawler access rules", riskTier: "APPROVAL", effort: 3, baseImpact: 3 };
  if (check.includes("internal-link") || check.includes("internal_link")) return { type: "internal_link", field: "anchorText", title: "Improve an internal link", riskTier: "APPROVAL", effort: 2, baseImpact: 2 };
  return null;
}

function valueFor(page: ObservedPage, field: string): string | null {
  if (field === "title") return page.title;
  if (field === "metaDescription") return page.metaDescription;
  const evidence = page.findings.find((finding) => finding.check.toLowerCase() === field);
  return typeof evidence?.evidence.value === "string" ? evidence.evidence.value : null;
}

function importance(page: ObservedPage, importantPages: string[]): number {
  const pageUrlKey = (value: string) => {
    try {
      const url = new URL(value);
      url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
      url.search = "";
      url.hash = "";
      if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "");
      return url.toString().replace(/\/$/, "");
    } catch {
      return value.toLowerCase().replace(/\/$/, "");
    }
  };
  const urlKey = pageUrlKey(page.canonicalUrl);
  const important = importantPages.some((url) => pageUrlKey(url) === urlKey);
  const pageTypeBoost = page.kind === "page" && page.url.replace(/\/$/, "").split("/").length <= 4 ? 1.25 : 1;
  return pageTypeBoost * (important ? 1.5 : 1);
}

function impactFor(base: number, page: ObservedPage, pageImportance: number): number {
  const impressions = page.metrics.current?.impressions;
  const position = page.metrics.current?.position;
  const traffic = impressions === null || impressions === undefined ? 1 : 1 + Math.log10(1 + Math.max(0, impressions));
  const opportunityWindow = position !== null && position !== undefined && position >= 5 && position <= 20 ? 2 : 1;
  return Math.round(base * traffic * opportunityWindow * pageImportance * 100) / 100;
}

function isProtected(url: string, paths: string[]): boolean {
  let pathname: string;
  try { pathname = new URL(url).pathname; } catch { return true; }
  return paths.some((raw) => {
    const path = raw.trim();
    if (!path) return false;
    if (path.includes("*")) {
      const escaped = path.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
      const regex = `^${escaped}(?:/|$)`;
      return new RegExp(regex).test(pathname);
    }
    const normalized = path.startsWith("/") ? path : `/${path}`;
    return pathname === normalized || pathname.startsWith(`${normalized.replace(/\/$/, "")}/`);
  });
}

function excludedTopic(candidateText: string, topics: string[]): boolean {
  const haystack = candidateText.toLocaleLowerCase();
  return topics.some((topic) => topic.trim() && haystack.includes(topic.trim().toLocaleLowerCase()));
}

export function mapObservationToOpportunities(observation: Observation, context: SiteContext, now = new Date()): OpportunityCandidate[] {
  const timestamp = now.toISOString();
  const candidates: OpportunityCandidate[] = [];
  for (const page of observation.pages) {
    if (isProtected(page.url, context.settings.protectedPaths)) continue;
    for (const finding of page.findings) {
      if (finding.status !== "warn" && finding.status !== "fail") continue;
      const mapped = mapFinding(finding);
      if (!mapped || mapped.riskTier === "NEVER") continue;
      if (excludedTopic(`${page.title ?? ""} ${page.url} ${finding.detail} ${page.primaryQuery ?? ""}`, context.settings.topicsToAvoid)) continue;
      const inputs = {
        impressions: page.metrics.current?.impressions ?? null,
        position: page.metrics.current?.position ?? null,
        clicks: page.metrics.current?.clicks ?? null,
        pageImportance: importance(page, context.businessProfile.important_pages),
      };
      candidates.push({
        id: `opp_${page.id}_${mapped.type}_${mapped.field}`,
        type: mapped.type,
        target: { pageId: page.id, kind: page.kind, url: page.url, field: mapped.field },
        currentValue: valueFor(page, mapped.field),
        evidence: { check: finding.check, detail: finding.detail, source: finding.source, metrics: page.metrics, inputs },
        riskTier: mapped.riskTier,
        effort: mapped.effort,
        impact: impactFor(mapped.baseImpact, page, inputs.pageImportance),
        score: 0,
        title: mapped.title,
        reason: finding.detail,
        firstSeenAt: timestamp,
        lastSeenAt: timestamp,
      });
    }
  }
  return dedupeScore(candidates.map((candidate) => ({ ...candidate, type: candidate.type, target: `${candidate.target.url}|${candidate.target.field}`, evidence: { ...candidate.evidence, candidate } })))
    .map((item) => ({ ...(item.evidence?.candidate as OpportunityCandidate), score: item.score ?? 0 }))
    .sort((a, b) => b.score - a.score || a.target.url.localeCompare(b.target.url) || a.type.localeCompare(b.type));
}

export type OpportunityRepository = {
  list(orgId: string, options: { siteId: string }): Promise<OpportunityRow[]>;
  insert(orgId: string, row: Omit<OpportunityRow, "id" | "created_at" | "org_id">): Promise<OpportunityRow>;
  update(orgId: string, id: string, patch: Partial<OpportunityRow>): Promise<OpportunityRow | null>;
};

function isOpen(row: OpportunityRow): boolean {
  const status = row.payload.status;
  return status !== "completed" && status !== "dismissed" && status !== "rejected" && status !== "closed";
}

export async function persistAndDedupeOpportunities(
  orgId: string,
  siteId: string,
  candidates: OpportunityCandidate[],
  repo: OpportunityRepository,
  limit: number,
): Promise<OpportunityCandidate[]> {
  const existing = await repo.list(orgId, { siteId });
  const openByTarget = new Map<string, OpportunityRow>();
  for (const row of existing.filter(isOpen)) {
    const target = row.payload.target as OpportunityCandidate["target"] | undefined;
    const type = row.payload.type;
    if (target && typeof type === "string") openByTarget.set(`${type}|${target.pageId}|${target.field}`, row);
  }
  const returned: OpportunityCandidate[] = [];
  for (const candidate of candidates) {
    const key = `${candidate.type}|${candidate.target.pageId}|${candidate.target.field}`;
    const prior = openByTarget.get(key);
    if (prior) {
      const previousPayload = prior.payload as Record<string, unknown>;
      const previousCandidate = previousPayload.candidate as OpportunityCandidate | undefined;
      const firstSeenAt = typeof previousPayload.firstSeenAt === "string" ? previousPayload.firstSeenAt : previousCandidate?.firstSeenAt ?? prior.created_at;
      const nextCandidate = { ...candidate, id: prior.id, firstSeenAt };
      await repo.update(orgId, prior.id, {
        title: nextCandidate.title,
        score: nextCandidate.score,
        payload: { ...previousPayload, status: "open", type: nextCandidate.type, target: nextCandidate.target, candidate: nextCandidate, firstSeenAt, lastSeenAt: nextCandidate.lastSeenAt },
      });
      returned.push(nextCandidate);
      openByTarget.delete(key);
    } else {
      const saved = await repo.insert(orgId, {
        site_id: siteId,
        title: candidate.title,
        score: candidate.score,
        payload: { status: "open", type: candidate.type, target: candidate.target, candidate, firstSeenAt: candidate.firstSeenAt, lastSeenAt: candidate.lastSeenAt },
      });
      returned.push({ ...candidate, id: saved.id });
    }
  }
  return returned.slice(0, Math.max(0, limit));
}
