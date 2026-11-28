export type GoogleCallContext = { orgId: string; connectedAccountId?: string };

export type GscQueryRow = { keys: string[]; clicks: number | null; impressions: number | null; ctr: number | null; position: number | null };

export interface GoogleSearchConsole {
  listSites(ctx: GoogleCallContext): Promise<{ siteUrl: string; permissionLevel?: string }[]>;
  searchAnalyticsQuery(
    params: {
      siteUrl: string;
      startDate: string;
      endDate: string;
      dimensions?: string[];
      rowLimit?: number;
    },
    ctx: GoogleCallContext,
  ): Promise<GscQueryRow[]>;
  inspectUrl(siteUrl: string, inspectionUrl: string, ctx: GoogleCallContext): Promise<unknown>;
  listSitemaps(siteUrl: string, ctx: GoogleCallContext): Promise<unknown>;
}

export type Ga4ReportRow = Record<string, string | number>;

export interface GoogleAnalytics {
  listProperties(ctx: GoogleCallContext): Promise<{ propertyId: string; displayName: string }[]>;
  listKeyEvents(propertyId: string, ctx: GoogleCallContext): Promise<string[]>;
  runReport(
    params: {
      propertyId: string;
      dateRanges: { startDate: string; endDate: string }[];
      dimensions?: string[];
      metrics?: string[];
      dimensionFilter?: unknown;
    },
    ctx: GoogleCallContext,
  ): Promise<Ga4ReportRow[]>;
  getMetadata(propertyId: string, ctx: GoogleCallContext): Promise<unknown>;
}
