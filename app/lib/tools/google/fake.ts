import type { GoogleAnalytics, GoogleSearchConsole } from "./types";

export function createFakeGsc(): GoogleSearchConsole {
  return {
    listSites: async () => [{ siteUrl: "https://example.com/", permissionLevel: "siteOwner" }],
    searchAnalyticsQuery: async () => [
      { keys: ["test query"], clicks: 10, impressions: 100, ctr: 0.1, position: 5.2 },
    ],
    inspectUrl: async () => ({ indexStatusResult: { coverageState: "Submitted and indexed" } }),
    listSitemaps: async () => ({ sitemap: [] }),
  };
}

export function createFakeGa4(): GoogleAnalytics {
  return {
    listProperties: async () => [{ propertyId: "12345", displayName: "Example property" }],
    listKeyEvents: async () => ["generate_lead", "purchase"],
    runReport: async () => [{ sessionSource: "chat.openai.com", sessions: 3 }],
    getMetadata: async () => ({ dimensions: [], metrics: [] }),
  };
}
