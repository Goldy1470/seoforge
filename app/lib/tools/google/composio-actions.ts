/** Composio action slugs we rely on — verify in Composio dashboard before deploy. */
export const COMPOSIO_GSC = {
  listSites: "GOOGLE_SEARCH_CONSOLE_LIST_SITES",
  searchAnalytics: "GOOGLE_SEARCH_CONSOLE_SEARCH_ANALYTICS_QUERY",
  inspectUrl: "GOOGLE_SEARCH_CONSOLE_INSPECT_URL",
  listSitemaps: "GOOGLE_SEARCH_CONSOLE_LIST_SITEMAPS",
  submitSitemap: "GOOGLE_SEARCH_CONSOLE_SUBMIT_SITEMAP",
  getSite: "GOOGLE_SEARCH_CONSOLE_GET_SITE",
} as const;

export const COMPOSIO_GA4 = {
  listAccountSummaries: "GOOGLE_ANALYTICS_LIST_ACCOUNT_SUMMARIES",
  listKeyEvents: "GOOGLE_ANALYTICS_LIST_KEY_EVENTS",
  runReport: "GOOGLE_ANALYTICS_RUN_REPORT",
  runRealtimeReport: "GOOGLE_ANALYTICS_RUN_REALTIME_REPORT",
  getMetadata: "GOOGLE_ANALYTICS_GET_METADATA",
  checkCompatibility: "GOOGLE_ANALYTICS_CHECK_COMPATIBILITY",
} as const;
