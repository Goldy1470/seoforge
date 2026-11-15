import type { DataProvider } from "@/lib/tools/data/types";
import { parseCitationRefs, urlsFromAnswerText } from "./parse";
import type { CitationCheckRecord, CitationParseResult } from "./types";
import { createFakeApiAnswerChecker, type ApiAnswerResult } from "./fake-api-answer";

export type RunCitationDeps = {
  data: DataProvider;
  ownHost: string;
  competitors?: string[];
  apiAnswer?: { check(query: string): Promise<ApiAnswerResult> };
};

export async function runCitationCheckForQuery(
  orgId: string,
  siteId: string,
  query: string,
  deps: RunCitationDeps,
): Promise<{ aio: CitationParseResult; api: CitationParseResult; costMicro: number }> {
  const aio = await deps.data.aiOverviewCitations(query, { orgId, siteId });
  const aioParsed = parseCitationRefs({
    query,
    platform: "google_aio",
    references: aio.references,
    ownHost: deps.ownHost,
    competitors: deps.competitors,
  });

  const apiChecker = deps.apiAnswer ?? createFakeApiAnswerChecker(deps.ownHost);
  const apiRes = await apiChecker.check(query);
  const apiRefs = apiRes.references.length ? apiRes.references : urlsFromAnswerText(apiRes.answerText);
  const apiParsed = parseCitationRefs({
    query,
    platform: "api_answer",
    references: apiRefs,
    ownHost: deps.ownHost,
    competitors: deps.competitors,
  });

  const costMicro = 1500;
  return { aio: aioParsed, api: apiParsed, costMicro };
}

export function toCheckRecords(
  orgId: string,
  siteId: string,
  query: string,
  aio: CitationParseResult,
  api: CitationParseResult,
  costMicro: number,
): CitationCheckRecord[] {
  const ts = new Date().toISOString();
  return [
    {
      id: `chk_aio_${hash(query)}`,
      orgId,
      siteId,
      query,
      platform: "google_aio",
      result: aio,
      costMicro: Math.floor(costMicro / 2),
      createdAt: ts,
    },
    {
      id: `chk_api_${hash(query)}`,
      orgId,
      siteId,
      query,
      platform: "api_answer",
      result: api,
      costMicro: Math.ceil(costMicro / 2),
      createdAt: ts,
    },
  ];
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36);
}
