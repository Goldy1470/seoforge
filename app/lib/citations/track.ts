import type { DataProvider } from "@/lib/tools/data/types";
import { parseCitationRefs, urlsFromAnswerText } from "./parse";
import type { CitationCheckRecord, CitationParseResult } from "./types";
import type { ApiAnswerResult } from "./fake-api-answer";

export type ApiAnswerChecker = { check(query: string): Promise<ApiAnswerResult> };

export type RunCitationDeps = {
  /** AI Overview source. Omitted -> that platform is not checked. */
  data?: DataProvider;
  /** API answer source. Omitted -> that platform is not checked (never faked). */
  apiAnswer?: ApiAnswerChecker;
  ownHost: string;
  competitors?: string[];
};

export type CitationCheckResult = {
  aio: CitationParseResult | null;
  api: CitationParseResult | null;
};

/**
 * Checks one question against whichever sources are configured. Costs are
 * recorded by the provider clients themselves, not estimated here.
 */
export async function runCitationCheckForQuery(
  orgId: string,
  siteId: string,
  query: string,
  deps: RunCitationDeps,
): Promise<CitationCheckResult> {
  let aio: CitationParseResult | null = null;
  if (deps.data) {
    const res = await deps.data.aiOverviewCitations(query, { orgId, siteId });
    aio = parseCitationRefs({
      query,
      platform: "google_aio",
      references: res.references,
      ownHost: deps.ownHost,
      competitors: deps.competitors,
    });
  }

  let api: CitationParseResult | null = null;
  if (deps.apiAnswer) {
    const res = await deps.apiAnswer.check(query);
    api = parseCitationRefs({
      query,
      platform: "api_answer",
      references: res.references.length ? res.references : urlsFromAnswerText(res.answerText),
      ownHost: deps.ownHost,
      competitors: deps.competitors,
    });
  }

  return { aio, api };
}

export function toCheckRecords(
  orgId: string,
  siteId: string,
  query: string,
  result: CitationCheckResult,
  now: Date = new Date(),
): CitationCheckRecord[] {
  const ts = now.toISOString();
  const out: CitationCheckRecord[] = [];
  if (result.aio) {
    out.push({ id: `chk_aio_${hash(query)}`, orgId, siteId, query, platform: "google_aio", result: result.aio, costMicro: 0, createdAt: ts });
  }
  if (result.api) {
    out.push({ id: `chk_api_${hash(query)}`, orgId, siteId, query, platform: "api_answer", result: result.api, costMicro: 0, createdAt: ts });
  }
  return out;
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36);
}
