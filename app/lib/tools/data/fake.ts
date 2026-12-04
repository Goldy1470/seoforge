import type { DataProvider } from "./types";

export function createFakeDataProvider(overrides: Partial<DataProvider> = {}): DataProvider {
  const base: DataProvider = {
    keywordVolume: async (keywords) => keywords.map((k) => ({ keyword: k, volume: 100, cpc: 1.2 })),
    serpOrganic: async (keyword) => [
      { position: 1, title: `Result for ${keyword}`, url: "https://example.com/a" },
    ],
    backlinksSummary: async () => ({ referringDomains: 12, backlinks: 40, rank: 220 }),
    backlinkCompetitors: async () => ["competitor.com"],
    rankedKeywords: async () => [],
    aiOverviewCitations: async (query) => ({
      query,
      references: [{ url: "https://example.com/cite", title: "Example" }],
    }),
  };
  return { ...base, ...overrides };
}
