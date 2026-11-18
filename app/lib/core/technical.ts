import type { AuditContext } from "./rubric/context";
import { parseRobots } from "./robots/parse";

export type TechnicalFinding = {
  check: string;
  status: "warn" | "ok";
  detail: string;
  evidence: Record<string, unknown>;
};

function ruleMatches(path: string, rule: string): boolean {
  const anchored = rule.endsWith("$");
  const body = anchored ? rule.slice(0, -1) : rule;
  const pattern = `^${body.split("*").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*")}${anchored ? "$" : ""}`;
  return new RegExp(pattern).test(path);
}

function blockedBy(path: string, disallow: string[], allow: string[]): string | null {
  const matches = [
    ...disallow.filter((rule) => rule && ruleMatches(path, rule)).map((rule) => ({ rule, allowed: false })),
    ...allow.filter((rule) => rule && ruleMatches(path, rule)).map((rule) => ({ rule, allowed: true })),
  ].sort((a, b) => b.rule.length - a.rule.length || Number(b.allowed) - Number(a.allowed));
  const best = matches[0];
  return best && !best.allowed ? best.rule : null;
}

export function auditTechnical(ctx: AuditContext): TechnicalFinding[] {
  const findings: TechnicalFinding[] = [];
  const $ = ctx.$;
  const robotsMeta = $("meta[name='robots'], meta[name='googlebot'], meta[name='bingbot']")
    .map((_, node) => $(node).attr("content") ?? "").get().join(",").toLowerCase();
  const noindex = /(?:^|[,\s])noindex(?:$|[,\s])/.test(robotsMeta);
  findings.push({
    check: "robots_meta",
    status: noindex ? "warn" : "ok",
    detail: noindex ? "A robots meta tag blocks indexing." : "No robots meta noindex directive was found.",
    evidence: { content: robotsMeta || null },
  });

  const canonical = $("link[rel='canonical']").first().attr("href")?.trim() ?? null;
  findings.push({
    check: "canonical",
    status: canonical ? "ok" : "warn",
    detail: canonical ? "A canonical URL is present." : "No canonical URL was found.",
    evidence: { canonical },
  });

  const viewport = $("meta[name='viewport']").length > 0;
  findings.push({
    check: "viewport",
    status: viewport ? "ok" : "warn",
    detail: viewport ? "A mobile viewport declaration is present." : "No mobile viewport declaration was found.",
    evidence: { present: viewport },
  });

  const schemaCount = $("script[type='application/ld+json']").length;
  findings.push({
    check: "structured_data",
    status: schemaCount ? "ok" : "warn",
    detail: schemaCount ? "Structured data is present." : "No JSON-LD structured data was found.",
    evidence: { jsonLdBlocks: schemaCount },
  });

  const parsed = new URL(ctx.url);
  const robots = ctx.robots_txt ? parseRobots(ctx.robots_txt) : {};
  const crawlerRules = robots["googlebot"] ?? robots["*"];
  const matchedRule = blockedBy(`${parsed.pathname}${parsed.search}`, crawlerRules?.disallow ?? [], crawlerRules?.allow ?? []);
  findings.push({
    check: "robots_txt",
    status: matchedRule ? "warn" : "ok",
    detail: matchedRule ? "robots.txt disallows this page for all crawlers or Googlebot." : "robots.txt has no matching wildcard or Googlebot disallow rule.",
    evidence: { disallow: matchedRule, robotsAvailable: ctx.robots_txt !== null },
  });

  const healthyStatus = ctx.status_code >= 200 && ctx.status_code < 400;
  findings.push({
    check: "http_status",
    status: healthyStatus ? "ok" : "warn",
    detail: healthyStatus ? `The page returned HTTP ${ctx.status_code}.` : `The page returned HTTP ${ctx.status_code}.`,
    evidence: { status: ctx.status_code },
  });
  return findings;
}
