import type { DataCallContext, DataProvider } from "./types";

/** BYOK DataForSEO — same interface; not used when treg token is set. */
export type DataForSeoDeps = {
  login: string;
  password: string;
  fetch?: typeof fetch;
  baseUrl?: string;
};

export function createDataForSeoProvider(deps: DataForSeoDeps): DataProvider {
  const base = deps.baseUrl ?? "https://api.dataforseo.com/v3";
  const auth = Buffer.from(`${deps.login}:${deps.password}`).toString("base64");
  const fetchFn = deps.fetch ?? fetch;

  async function post<T>(path: string, body: unknown, _ctx: DataCallContext): Promise<T> {
    const res = await fetchFn(`${base}${path}`, {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`DataForSEO HTTP ${res.status}`);
    return res.json() as Promise<T>;
  }

  return {
    keywordVolume: async (keywords, ctx) => {
      const data = await post("/keywords_data/google_ads/search_volume/live", [{ keywords }], ctx);
      void data;
      return keywords.map((k) => ({ keyword: k, volume: null, cpc: null }));
    },
    serpOrganic: async () => [],
    backlinksSummary: async () => ({ referringDomains: null, backlinks: null }),
    backlinkCompetitors: async () => [],
    rankedKeywords: async () => [],
    aiOverviewCitations: async (query) => ({ query, references: [] }),
  };
}
