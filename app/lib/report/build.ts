import { auditPage, auditContextFromHtml } from "@/lib/core/rubric";
import { detectPlatform } from "@/lib/core/platform/detect";
import { clickPathFor } from "./platform-instructions";
import { fixesFromSignals } from "./prioritize";
import { buildFixBundle } from "./bundle";
import type { ReportModeResult } from "./types";

const AGENT_PLATFORMS = new Set(["wordpress", "shopify", "webflow", "wix"]);

export function buildReportMode(input: {
  url: string;
  html: string;
  headers?: Record<string, string>;
}): ReportModeResult {
  const platform = detectPlatform(input.html, input.headers ?? {});
  const ctx = auditContextFromHtml(input.html, { url: input.url });
  const audit = auditPage(ctx);
  const fixes = fixesFromSignals(audit.signals, (topic) => clickPathFor(platform, topic));
  const fixLines = fixes.map(
    (f) => `**${f.label}** (${f.status}): ${f.recommendation}${f.copyPaste ? ` Copy: \`${f.copyPaste}\`` : ""}`,
  );
  const host = safeHost(input.url);
  const bundle = buildFixBundle({
    url: input.url,
    siteName: host,
    title: extractTitle(input.html),
    metaDescription: extractMeta(input.html),
    rubricScore: audit.score.total_score,
    fixLines,
  });
  return {
    url: input.url,
    platform,
    rubricScore: audit.score.total_score,
    fixes,
    bundle,
    agentAvailable: AGENT_PLATFORMS.has(platform),
  };
}

function safeHost(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return "site";
  }
}

function extractTitle(html: string) {
  const m = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  return m?.[1]?.trim();
}

function extractMeta(html: string) {
  const m = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);
  return m?.[1]?.trim();
}
