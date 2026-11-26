import * as cheerio from "cheerio";
import { auditPage, auditContextFromHtml } from "../core/rubric";
import { extractPage } from "../core/parse/extract";
import { ruleFirst, ruleHeadings, ruleImages, ruleMeta, ruleTitle, anchorFindings } from "../core/on-page/rules";
import { auditTechnical } from "../core/technical";
import { safeFetch, type SafeFetchOptions, type SafeFetchResult } from "../tools/fetch/safe-fetch";
import type { DataProvider } from "../tools/data/types";
import type { GscQueryRow, GoogleSearchConsole } from "../tools/google/types";
import type { ContentRef, SiteConnector } from "../tools/site/types";
import type { RunLimits } from "./types";
import type { SiteContext } from "./context";
import { loadSiteContext } from "./context";

export type GscMetrics = { clicks: number | null; impressions: number | null; ctr: number | null; position: number | null };
export type ObservationFinding = {
  source: "rubric" | "on_page" | "technical" | "fetch";
  check: string;
  status: "warn" | "fail";
  detail: string;
  evidence: Record<string, unknown>;
};
export type ObservedPage = {
  id: string;
  kind: ContentRef["kind"];
  url: string;
  canonicalUrl: string;
  title: string | null;
  metaDescription: string | null;
  rubricScore: number | null;
  wordCount: number | null;
  /** Short in-memory source sample used only for deterministic proposal checks; omitted from snapshots and planner input. */
  sourceTextSample?: string;
  findings: ObservationFinding[];
  metrics: { current: GscMetrics | null; previous: GscMetrics | null };
  primaryQuery: string | null;
};
export type ObservedQuery = {
  query: string;
  current: GscMetrics | null;
  previous: GscMetrics | null;
  marketResults?: unknown[];
};

export type Observation = {
  rubricScore: number | null;
  gscRows: number | null;
  siteHealthy: boolean;
  siteSummary: {
    url: string;
    pagesDiscovered: number;
    pagesAudited: number;
    rubricScore: number | null;
    gscConnected: boolean;
  };
  pages: ObservedPage[];
  queries: ObservedQuery[];
  gsc: {
    connected: boolean;
    siteUrl: string | null;
    currentWindow: { startDate: string; endDate: string };
    previousWindow: { startDate: string; endDate: string };
  };
  sourcesUsed: string[];
  sourcesMissing: string[];
  budgetUsed: { fetches: number; pagesFetched: number; marketQueries: number; dataSpendMicro: number };
};

export type SafeFetcher = (url: string, options?: SafeFetchOptions) => Promise<SafeFetchResult>;
export type ObserveDeps = {
  site: SiteConnector;
  siteContext?: SiteContext;
  gsc?: GoogleSearchConsole;
  data?: DataProvider;
  fetcher?: SafeFetcher;
  now?: () => Date;
  maxFetches?: number;
  concurrency?: number;
  marketQueryLimit?: number;
};

type Windows = { current: { startDate: string; endDate: string }; previous: { startDate: string; endDate: string } };
type FetchedMetricRow = { key: string; metrics: GscMetrics };

export function buildGscDateWindows(now: Date = new Date()): Windows {
  const utcMidnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const day = 24 * 60 * 60 * 1000;
  const date = (offset: number) => new Date(utcMidnight - offset * day).toISOString().slice(0, 10);
  return {
    current: { startDate: date(30), endDate: date(3) },
    previous: { startDate: date(58), endDate: date(31) },
  };
}

function canonicalize(raw: string, base: string): string | null {
  try {
    const url = new URL(raw, base);
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.host.toLowerCase() !== new URL(base).host.toLowerCase()) return null;
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_.+|fbclid|gclid|mc_cid|mc_eid)$/i.test(key)) url.searchParams.delete(key);
    }
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "");
    return url.toString();
  } catch {
    return null;
  }
}

function cleanMetrics(rows: GscQueryRow[]): GscMetrics | null {
  if (!rows.length) return null;
  const sum = (field: "clicks" | "impressions") => {
    const values = rows.map((row) => row[field]).filter((value): value is number => typeof value === "number");
    return values.length ? values.reduce((total, value) => total + value, 0) : null;
  };
  const clicks = sum("clicks");
  const impressions = sum("impressions");
  const positions = rows.filter((row) => typeof row.position === "number");
  const weight = positions.reduce((total, row) => total + (row.impressions ?? 0), 0);
  const position = positions.length
    ? weight > 0
      ? positions.reduce((total, row) => total + (row.position! * (row.impressions ?? 0)), 0) / weight
      : positions.reduce((total, row) => total + row.position!, 0) / positions.length
    : null;
  const ctrs = rows.map((row) => row.ctr).filter((value): value is number => typeof value === "number");
  const ctr = clicks !== null && impressions !== null && impressions > 0
    ? clicks / impressions
    : ctrs.length ? ctrs.reduce((total, value) => total + value, 0) / ctrs.length : null;
  return { clicks, impressions, ctr, position };
}

function aggregateRows(rows: GscQueryRow[], index: number, baseUrl: string, isUrl = false): FetchedMetricRow[] {
  const grouped = new Map<string, GscQueryRow[]>();
  for (const row of rows) {
    const rawKey = row.keys[index];
    if (typeof rawKey !== "string" || !rawKey) continue;
    const key = isUrl ? canonicalize(rawKey, baseUrl) ?? rawKey : rawKey;
    grouped.set(key, [...(grouped.get(key) ?? []), row]);
  }
  return [...grouped].map(([key, values]) => ({ key, metrics: cleanMetrics(values)! }));
}

function matchingMetrics(rows: FetchedMetricRow[], key: string): GscMetrics | null {
  return rows.find((row) => row.key === key)?.metrics ?? null;
}

function domainKey(value: string): string {
  return value.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");
}

export function gscPropertyForSite(sites: { siteUrl: string }[], siteUrl: string): string | null {
  const wanted = domainKey(new URL(siteUrl).host);
  return sites.find((site) => {
    const candidate = site.siteUrl.startsWith("sc-domain:")
      ? site.siteUrl.slice("sc-domain:".length)
      : (() => { try { return new URL(site.siteUrl).host; } catch { return ""; } })();
    return domainKey(candidate) === wanted;
  })?.siteUrl ?? null;
}

async function mapWithLimit<T, R>(items: T[], concurrency: number, callback: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const count = Math.min(items.length, Math.max(1, concurrency));
  await Promise.all(Array.from({ length: count }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      results[index] = await callback(items[index]!, index);
    }
  }));
  return results;
}

function sitemapLocations(xml: string): string[] {
  const $ = cheerio.load(xml, { xmlMode: true });
  return $("loc").map((_, node) => $(node).text().trim()).get().filter(Boolean);
}

function sitemapUrlsFromXml(baseUrl: string, xml: string): { pages: string[]; childSitemaps: string[] } {
  const locations = sitemapLocations(xml);
  const root = cheerio.load(xml, { xmlMode: true });
  const isIndex = root("sitemapindex").length > 0;
  if (isIndex) return { pages: [], childSitemaps: locations };
  return { pages: locations.map((url) => canonicalize(url, baseUrl)).filter((url): url is string => !!url), childSitemaps: [] };
}

function isUsableHtml(status: number, headers: Record<string, string>): boolean {
  const contentType = (headers["content-type"] ?? "").toLowerCase();
  return status >= 200 && status < 400 && (!contentType || contentType.includes("text/html") || contentType.includes("application/xhtml+xml"));
}

function onPageFindings(ctx: ReturnType<typeof auditContextFromHtml>, parsed: ReturnType<typeof extractPage>, query: string | null): ObservationFinding[] {
  const out: ObservationFinding[] = [];
  const append = (check: string, level: string, detail: string) => {
    if (level === "warn") out.push({ source: "on_page", check, status: "warn", detail, evidence: { rule: check } });
  };
  for (const row of ruleTitle(parsed.title ?? "", query ?? "")) append(row.rule, row.level, row.detail);
  for (const row of ruleMeta(parsed.metaDesc ?? "", parsed.title ?? "")) append(row.rule, row.level, row.detail);
  for (const row of ruleHeadings(parsed.headings)) append(row.rule, row.level, row.detail);
  const text = ctx.text;
  const firstSentence = text.split(/(?<=[.!?])\s+/)[0] ?? text;
  for (const row of ruleFirst(firstSentence.slice(0, 280), parsed.h1 ?? "", query ?? "")) append(row.rule, row.level, row.detail);
  for (const row of ruleImages(parsed.missingAlts)) append(row.rule, row.level, row.detail);
  ctx.$("a[href]").each((_, node) => {
    const href = ctx.$(node).attr("href") ?? "";
    if (!href) return;
    try {
      if (new URL(href, ctx.url).hostname !== new URL(ctx.url).hostname) return;
      const anchor = ctx.$(node).text().trim();
      for (const row of anchorFindings(anchor, "")) append(row.rule, row.level, row.detail);
    } catch {
      // Ignore malformed links; technical validation covers the page itself.
    }
  });
  return out;
}

async function readGsc(
  deps: ObserveDeps,
  context: SiteContext,
  windows: Windows,
  sourcesUsed: string[],
  sourcesMissing: string[],
): Promise<{ siteUrl: string | null; pageCurrent: FetchedMetricRow[]; pagePrevious: FetchedMetricRow[]; queryCurrent: FetchedMetricRow[]; queryPrevious: FetchedMetricRow[]; matrixCurrent: GscQueryRow[]; rowsCount: number | null }> {
  if (!context.gscConnection) {
    sourcesMissing.push("gsc: not connected");
    return { siteUrl: null, pageCurrent: [], pagePrevious: [], queryCurrent: [], queryPrevious: [], matrixCurrent: [], rowsCount: null };
  }
  if (!deps.gsc) {
    sourcesMissing.push("gsc: connector unavailable");
    return { siteUrl: null, pageCurrent: [], pagePrevious: [], queryCurrent: [], queryPrevious: [], matrixCurrent: [], rowsCount: null };
  }
  try {
    const sites = await deps.gsc.listSites({ orgId: context.orgId });
    const siteUrl = gscPropertyForSite(sites, context.site.url);
    if (!siteUrl) {
      sourcesMissing.push("gsc: site not available");
      return { siteUrl: null, pageCurrent: [], pagePrevious: [], queryCurrent: [], queryPrevious: [], matrixCurrent: [], rowsCount: null };
    }
    const query = async (range: { startDate: string; endDate: string }, dimensions: string[]) => deps.gsc!.searchAnalyticsQuery({
      siteUrl,
      startDate: range.startDate,
      endDate: range.endDate,
      dimensions,
      rowLimit: dimensions.length === 2 ? 25_000 : dimensions[0] === "page" ? 25_000 : 1_000,
    }, { orgId: context.orgId });
    const [pageCurrentRows, pagePreviousRows, queryCurrentRows, queryPreviousRows, matrixCurrent] = await Promise.all([
      query(windows.current, ["page"]),
      query(windows.previous, ["page"]),
      query(windows.current, ["query"]),
      query(windows.previous, ["query"]),
      query(windows.current, ["page", "query"]),
    ]);
    sourcesUsed.push("google_search_console");
    return {
      siteUrl,
      pageCurrent: aggregateRows(pageCurrentRows, 0, context.site.url, true),
      pagePrevious: aggregateRows(pagePreviousRows, 0, context.site.url, true),
      queryCurrent: aggregateRows(queryCurrentRows, 0, context.site.url),
      queryPrevious: aggregateRows(queryPreviousRows, 0, context.site.url),
      matrixCurrent,
      rowsCount: pageCurrentRows.length + queryCurrentRows.length,
    };
  } catch {
    sourcesMissing.push("gsc: unavailable");
    return { siteUrl: null, pageCurrent: [], pagePrevious: [], queryCurrent: [], queryPrevious: [], matrixCurrent: [], rowsCount: null };
  }
}

export async function observe(deps: ObserveDeps, orgId: string, siteId: string, runLimits?: RunLimits): Promise<Observation> {
  const context = deps.siteContext ?? await loadSiteContext(orgId, siteId);
  if (context.orgId !== orgId || context.siteId !== siteId) throw new Error("observation context scope does not match run scope");
  const siteUrl = context.site.url;
  const windows = buildGscDateWindows((deps.now ?? (() => new Date()))());
  const sourcesUsed: string[] = [];
  const sourcesMissing: string[] = [];
  const fetcher = deps.fetcher ?? safeFetch;
  const planPages = context.plan.limits.pages_fetched ?? 50;
  const runPages = runLimits?.maxPagesFetched ?? 50;
  const pageLimit = Math.max(0, Math.min(planPages, runPages));
  const maxFetches = Math.max(0, deps.maxFetches ?? pageLimit + 6);
  const fetchBudget = { used: 0, max: maxFetches, pagesFetched: 0 };
  const fetchText = async (url: string, accept?: string[]): Promise<SafeFetchResult> => {
    if (fetchBudget.used >= fetchBudget.max) throw new Error("fetch budget reached");
    fetchBudget.used += 1;
    return fetcher(url, { timeoutMs: 10_000, maxBytes: 2 * 1024 * 1024, ...(accept ? { accept } : {}) });
  };

  let robotsText: string | null = null;
  let llmsText: string | null = null;
  let sitemapHints: string[] = [];
  try {
    const robots = await fetchText(new URL("/robots.txt", siteUrl).toString());
    if (robots.status >= 200 && robots.status < 300) {
      robotsText = robots.text;
      sitemapHints = [...robotsText.matchAll(/^\s*sitemap\s*:\s*(\S+)\s*$/gim)].map((match) => match[1]!).slice(0, 3);
      sourcesUsed.push("robots_txt");
    } else {
      sourcesMissing.push("robots.txt: unavailable");
    }
  } catch (error) {
    sourcesMissing.push(String(error).includes("fetch budget reached") ? "robots.txt: fetch budget reached" : "robots.txt: unavailable");
  }

  try {
    const llms = await fetchText(new URL("/llms.txt", siteUrl).toString());
    if (llms.status >= 200 && llms.status < 300) {
      llmsText = llms.text;
      sourcesUsed.push("llms_txt");
    } else {
      sourcesMissing.push("llms.txt: unavailable");
    }
  } catch (error) {
    sourcesMissing.push(String(error).includes("fetch budget reached") ? "llms.txt: fetch budget reached" : "llms.txt: unavailable");
  }

  const sitemapPageUrls: string[] = [];
  const hintedSitemaps = sitemapHints.map((hint) => canonicalize(hint, siteUrl)).filter((url): url is string => !!url);
  const sitemapQueue = (hintedSitemaps.length ? hintedSitemaps : [new URL("/sitemap.xml", siteUrl).toString()]).slice(0, 3);
  const fetchedSitemaps = new Set<string>();
  while (sitemapQueue.length && fetchedSitemaps.size < 3 && fetchBudget.used < fetchBudget.max) {
    const sitemapUrl = sitemapQueue.shift()!;
    if (fetchedSitemaps.has(sitemapUrl)) continue;
    fetchedSitemaps.add(sitemapUrl);
    try {
      const result = await fetchText(sitemapUrl);
      if (result.status < 200 || result.status >= 300) throw new Error("sitemap unavailable");
      const found = sitemapUrlsFromXml(siteUrl, result.text);
      sitemapPageUrls.push(...found.pages);
      const safeChildren = found.childSitemaps.map((child) => canonicalize(child, siteUrl)).filter((child): child is string => !!child);
      sitemapQueue.push(...safeChildren.filter((child) => !fetchedSitemaps.has(child)).slice(0, 3 - fetchedSitemaps.size));
      sourcesUsed.push("sitemap");
    } catch (error) {
      if (String(error).includes("fetch budget reached")) {
        sourcesMissing.push("sitemap: fetch budget reached");
        break;
      }
      sourcesMissing.push("sitemap: unavailable");
    }
  }
  if (!sourcesUsed.includes("sitemap") && !sourcesMissing.some((source) => source.startsWith("sitemap:"))) sourcesMissing.push("sitemap: unavailable");

  let contentRefs: ContentRef[] = [];
  try {
    contentRefs = await deps.site.listContent();
    if (contentRefs.length) sourcesUsed.push("site_connector");
    else sourcesMissing.push("site connector: no content URLs");
  } catch {
    sourcesMissing.push("site connector: content listing unavailable");
  }

  const candidates = new Map<string, ContentRef>();
  for (const ref of contentRefs) {
    const url = ref.url ? canonicalize(ref.url, siteUrl) : null;
    if (url && !candidates.has(url)) candidates.set(url, { ...ref, url });
  }
  for (const url of sitemapPageUrls) {
    if (!candidates.has(url)) candidates.set(url, { id: url, kind: "page", url });
  }
  if (!candidates.size) sourcesMissing.push("pages: no discoverable URLs");

  const gsc = await readGsc(deps, context, windows, sourcesUsed, sourcesMissing);
  const prioritized = [...candidates.values()].sort((a, b) => {
    const aKey = canonicalize(a.url ?? "", siteUrl) ?? "";
    const bKey = canonicalize(b.url ?? "", siteUrl) ?? "";
    const aImpressions = matchingMetrics(gsc.pageCurrent, aKey)?.impressions;
    const bImpressions = matchingMetrics(gsc.pageCurrent, bKey)?.impressions;
    return (bImpressions ?? -1) - (aImpressions ?? -1);
  }).slice(0, pageLimit);

  if (candidates.size > prioritized.length) sourcesMissing.push("pages: capped by plan or run limit");
  const pageDrafts = await mapWithLimit(prioritized, deps.concurrency ?? 3, async (ref) => {
    const pageUrl = ref.url!;
    const canonical = canonicalize(pageUrl, siteUrl) ?? pageUrl;
    let htmlResult: SafeFetchResult;
    try {
      htmlResult = await fetchText(pageUrl, ["text/html", "application/xhtml+xml"]);
      if (!isUsableHtml(htmlResult.status, htmlResult.headers)) throw new Error(`HTTP ${htmlResult.status} was not a readable HTML page`);
    } catch (error) {
      const message = String(error).includes("fetch budget reached") ? "Fetch budget reached before this page could be audited." : "The page could not be fetched safely.";
      return {
        id: ref.id,
        kind: ref.kind,
        url: pageUrl,
        canonicalUrl: canonical,
        title: null,
        metaDescription: null,
        rubricScore: null,
        wordCount: null,
        sourceTextSample: undefined,
        findings: [{ source: "fetch", check: "safe_fetch", status: "warn", detail: message, evidence: {} }],
        metrics: { current: matchingMetrics(gsc.pageCurrent, canonical), previous: matchingMetrics(gsc.pagePrevious, canonical) },
        primaryQuery: null,
      } satisfies ObservedPage;
    }

    fetchBudget.pagesFetched += 1;
    const finalUrl = canonicalize(htmlResult.url, siteUrl) ?? pageUrl;
    const $ = cheerio.load(htmlResult.text);
    const canonicalHref = $("link[rel='canonical']").first().attr("href");
    const canonicalFinal = canonicalHref ? canonicalize(canonicalHref, finalUrl) ?? finalUrl : finalUrl;
    const pageRows = gsc.matrixCurrent.filter((row) => canonicalize(row.keys[0] ?? "", siteUrl) === finalUrl && !!row.keys[1]);
    const primaryQuery = pageRows.sort((a, b) => (b.impressions ?? -1) - (a.impressions ?? -1))[0]?.keys[1] ?? null;
    const auditContext = auditContextFromHtml(htmlResult.text, {
      url: finalUrl,
      status_code: htmlResult.status,
      html_bytes: htmlResult.bodyBytes,
      robots_txt: robotsText,
      llms_txt: llmsText,
      now: Math.floor((deps.now ?? (() => new Date()))().getTime() / 1000),
    });
    const rubric = auditPage(auditContext, primaryQuery);
    const parsed = extractPage(htmlResult.text);
    const findings: ObservationFinding[] = [
      ...rubric.signals.filter((signal) => signal.status === "warn" || signal.status === "fail").map((signal) => ({
        source: "rubric" as const, check: signal.key, status: signal.status as "warn" | "fail",
        detail: signal.label, evidence: signal.evidence,
      })),
      ...onPageFindings(auditContext, parsed, primaryQuery),
      ...auditTechnical(auditContext).filter((finding) => finding.status === "warn").map((finding) => ({ ...finding, status: "warn" as const, source: "technical" as const })),
    ];
    return {
      id: ref.id,
      kind: ref.kind,
      url: finalUrl,
      canonicalUrl: canonicalFinal,
      title: parsed.title ?? null,
      metaDescription: parsed.metaDesc ?? null,
      rubricScore: rubric.score.total_score,
      wordCount: parsed.wordCount,
      sourceTextSample: $("body").text().replace(/\s+/g, " ").trim().slice(0, 12_000),
      findings,
      metrics: { current: matchingMetrics(gsc.pageCurrent, canonicalFinal), previous: matchingMetrics(gsc.pagePrevious, canonicalFinal) },
      primaryQuery,
    } satisfies ObservedPage;
  });

  const pages: ObservedPage[] = [];
  const seenCanonical = new Set<string>();
  for (const page of pageDrafts) {
    const key = canonicalize(page.canonicalUrl, siteUrl) ?? page.canonicalUrl;
    if (seenCanonical.has(key)) continue;
    seenCanonical.add(key);
    pages.push(page);
  }

  const queryKeys = new Set([...gsc.queryCurrent, ...gsc.queryPrevious].map((row) => row.key));
  const queries: ObservedQuery[] = [...queryKeys].map((query) => ({
    query,
    current: matchingMetrics(gsc.queryCurrent, query),
    previous: matchingMetrics(gsc.queryPrevious, query),
  })).sort((a, b) => (b.current?.impressions ?? -1) - (a.current?.impressions ?? -1));

  const settings = context.site.settings && typeof context.site.settings === "object" ? context.site.settings as Record<string, unknown> : {};
  const marketLocationCode = typeof settings.market_location_code === "number" ? settings.market_location_code : null;
  const dataLimit = Math.min(runLimits?.maxDataSpendMicro ?? Number.MAX_SAFE_INTEGER, context.plan.limits.data_spend_micro ?? Number.MAX_SAFE_INTEGER);
  if (deps.data && marketLocationCode && dataLimit > (deps.data.getSpendMicro?.() ?? 0)) {
    for (const candidate of queries.filter((row) => (row.current?.impressions ?? 0) > 0).slice(0, deps.marketQueryLimit ?? 3)) {
      const remaining = dataLimit - (deps.data.getSpendMicro?.() ?? 0);
      if (remaining <= 0) break;
      try {
        const results = await deps.data.serpOrganic(candidate.query, marketLocationCode, {
          orgId: context.orgId,
          siteId: context.siteId,
          maxCostMicro: remaining,
        });
        candidate.marketResults = results;
      } catch {
        sourcesMissing.push("market data: unavailable within run budget");
        break;
      }
    }
    if (queries.some((row) => row.marketResults?.length)) sourcesUsed.push("market_data");
  }

  let siteHealthy = false;
  try {
    const health = await deps.site.health();
    siteHealthy = health.ok;
    if (health.details?.mode === "report") sourcesMissing.push("site connector: report mode");
  } catch {
    sourcesMissing.push("site connector: health check unavailable");
  }
  const rubricScores = pages.map((page) => page.rubricScore).filter((score): score is number => score !== null);
  const rubricScore = rubricScores.length ? rubricScores.reduce((sum, value) => sum + value, 0) / rubricScores.length : null;
  const sourcesMissingUnique = [...new Set(sourcesMissing)];
  return {
    rubricScore,
    gscRows: gsc.rowsCount,
    siteHealthy,
    siteSummary: {
      url: context.site.url,
      pagesDiscovered: candidates.size,
      pagesAudited: fetchBudget.pagesFetched,
      rubricScore,
      gscConnected: gsc.siteUrl !== null,
    },
    pages,
    queries,
    gsc: { connected: gsc.siteUrl !== null, siteUrl: gsc.siteUrl, currentWindow: windows.current, previousWindow: windows.previous },
    sourcesUsed: [...new Set(sourcesUsed)],
    sourcesMissing: sourcesMissingUnique,
    budgetUsed: {
      fetches: fetchBudget.used,
      pagesFetched: fetchBudget.pagesFetched,
      marketQueries: queries.filter((row) => row.marketResults !== undefined).length,
      dataSpendMicro: deps.data?.getSpendMicro?.() ?? 0,
    },
  };
}

export function compactObservationSnapshot(observation: Observation) {
  return {
    siteSummary: observation.siteSummary,
    gsc: observation.gsc,
    sourcesUsed: observation.sourcesUsed,
    sourcesMissing: observation.sourcesMissing,
    budgetUsed: observation.budgetUsed,
    pages: observation.pages.map((page) => ({
      id: page.id,
      url: page.url,
      canonicalUrl: page.canonicalUrl,
      rubricScore: page.rubricScore,
      metrics: page.metrics,
      findingCount: page.findings.length,
      findings: page.findings.slice(0, 8).map(({ source, check, status, evidence }) => ({ source, check, status, evidence })),
    })),
    queries: observation.queries.slice(0, 20).map(({ query, current, previous }) => ({ query, current, previous })),
  };
}
