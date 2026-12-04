import { TREG_ENDPOINTS, type TregEndpointId } from "./catalog";
import { tregCall, type TregDeps } from "./treg-client";
import type {
  BacklinkSummary,
  DataCallContext,
  DataProvider,
  KeywordVolumeRow,
  SerpRow,
} from "./types";

function pickItems(data: unknown): unknown[] {
  if (!data || typeof data !== "object") return [];
  const tasks = (data as { tasks?: unknown[] }).tasks;
  if (!Array.isArray(tasks)) return [];
  const out: unknown[] = [];
  for (const task of tasks) {
    const result = (task as { result?: unknown[] }).result;
    if (Array.isArray(result)) {
      for (const r of result) {
        const items = (r as { items?: unknown[] }).items;
        if (Array.isArray(items)) out.push(...items);
      }
    }
  }
  return out;
}

export function createTregDataProvider(deps: TregDeps): DataProvider {
  let spendMicro = 0;
  const call = async <T>(endpointId: TregEndpointId, body: unknown, ctx: DataCallContext) =>
    tregCall<T>(endpointId, body, ctx, {
      ...deps,
      onCost: async (record) => {
        spendMicro += record.costMicro;
        await deps.onCost?.(record);
      },
    });
  return {
    getSpendMicro: () => spendMicro,
    async keywordVolume(keywords, ctx) {
      const { data } = await call(TREG_ENDPOINTS.keywordVolume, { keywords }, ctx);
      return pickItems(data).map((row) => {
        const r = row as { keyword?: string; search_volume?: number; cpc?: number };
        return {
          keyword: String(r.keyword ?? ""),
          volume: typeof r.search_volume === "number" ? r.search_volume : null,
          cpc: typeof r.cpc === "number" ? r.cpc : null,
        } satisfies KeywordVolumeRow;
      });
    },
    async serpOrganic(keyword, locationCode, ctx) {
      const { data } = await call(
        TREG_ENDPOINTS.serpOrganic,
        { keyword, location_code: locationCode, language_code: "en" },
        ctx,
      );
      return pickItems(data).map((row, i) => {
        const r = row as { rank_absolute?: number; title?: string; url?: string; description?: string };
        return {
          position: r.rank_absolute ?? i + 1,
          title: String(r.title ?? ""),
          url: String(r.url ?? ""),
          snippet: r.description,
        } satisfies SerpRow;
      });
    },
    async backlinksSummary(target, ctx) {
      const { data } = await call(TREG_ENDPOINTS.backlinksSummary, { target }, ctx);
      const item = pickItems(data)[0] as { referring_domains?: number; backlinks?: number; rank?: number } | undefined;
      return {
        referringDomains: item?.referring_domains ?? null,
        backlinks: item?.backlinks ?? null,
        rank: item?.rank ?? null,
      } satisfies BacklinkSummary;
    },
    async backlinkCompetitors(domain, ctx) {
      const { data } = await call(TREG_ENDPOINTS.backlinkCompetitors, { target: domain }, ctx);
      return pickItems(data)
        .map((r) => (r as { domain?: string }).domain)
        .filter((d): d is string => typeof d === "string");
    },
    async rankedKeywords(domain, ctx) {
      const { data } = await call(TREG_ENDPOINTS.rankedKeywords, { target: domain }, ctx);
      return pickItems(data).map((row, i) => {
        const r = row as { keyword_data?: { keyword?: string }; rank_absolute?: number; url?: string };
        return {
          position: r.rank_absolute ?? i + 1,
          title: String(r.keyword_data?.keyword ?? ""),
          url: String(r.url ?? ""),
        } satisfies SerpRow;
      });
    },
    async aiOverviewCitations(query, ctx) {
      const { data } = await call(TREG_ENDPOINTS.aiOverviewSerpApi, { q: query, hl: "en", gl: "us" }, ctx);
      const aio = (data as { ai_overview?: { references?: { title?: string; link?: string; source?: string }[] } })
        .ai_overview;
      const refs = (aio?.references ?? []).map((ref) => ({
        title: ref.title,
        url: String(ref.link ?? ""),
        source: ref.source,
      }));
      return { query, references: refs.filter((r) => r.url), raw: data };
    },
  };
}
