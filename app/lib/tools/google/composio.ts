import { COMPOSIO_GA4, COMPOSIO_GSC } from "./composio-actions";
import type { Ga4ReportRow, GscQueryRow, GoogleAnalytics, GoogleCallContext, GoogleSearchConsole } from "./types";

export type ComposioDeps = {
  apiKey: string;
  baseUrl?: string;
  fetch?: typeof fetch;
};

type ExecuteArgs = { action: string; parameters: Record<string, unknown>; userId: string };

async function executeTool<T>(deps: ComposioDeps, args: ExecuteArgs): Promise<T> {
  const base = (deps.baseUrl ?? process.env.COMPOSIO_BASE_URL ?? "https://backend.composio.dev").replace(/\/$/, "");
  const fetchFn = deps.fetch ?? fetch;
  const res = await fetchFn(`${base}/api/v3/tools/execute/${args.action}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": deps.apiKey,
    },
    body: JSON.stringify({
      user_id: args.userId,
      arguments: args.parameters,
    }),
  });
  if (!res.ok) throw new Error(`Composio HTTP ${res.status}`);
  const json = (await res.json()) as { data?: T };
  return json.data as T;
}

export function createComposioGsc(deps: ComposioDeps): GoogleSearchConsole {
  const user = (ctx: GoogleCallContext) => ctx.orgId;
  return {
    async listSites(ctx) {
      const data = await executeTool<{ siteEntry?: { siteUrl: string; permissionLevel?: string }[] }>(deps, {
        action: COMPOSIO_GSC.listSites,
        parameters: {},
        userId: user(ctx),
      });
      return data?.siteEntry ?? [];
    },
    async searchAnalyticsQuery(params, ctx) {
      const data = await executeTool<{ rows?: { keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number }[] }>(
        deps,
        {
          action: COMPOSIO_GSC.searchAnalytics,
          parameters: {
            site_url: params.siteUrl,
            start_date: params.startDate,
            end_date: params.endDate,
            dimensions: params.dimensions ?? ["query"],
            row_limit: params.rowLimit ?? 1000,
          },
          userId: user(ctx),
        },
      );
      return (data?.rows ?? []).map((r) => ({
        keys: r.keys ?? [],
        clicks: typeof r.clicks === "number" ? r.clicks : null,
        impressions: typeof r.impressions === "number" ? r.impressions : null,
        ctr: typeof r.ctr === "number" ? r.ctr : null,
        position: typeof r.position === "number" ? r.position : null,
      })) satisfies GscQueryRow[];
    },
    async inspectUrl(siteUrl, inspectionUrl, ctx) {
      return executeTool(deps, {
        action: COMPOSIO_GSC.inspectUrl,
        parameters: { site_url: siteUrl, inspection_url: inspectionUrl },
        userId: user(ctx),
      });
    },
    async listSitemaps(siteUrl, ctx) {
      return executeTool(deps, {
        action: COMPOSIO_GSC.listSitemaps,
        parameters: { site_url: siteUrl },
        userId: user(ctx),
      });
    },
  };
}

export function createComposioGa4(deps: ComposioDeps): GoogleAnalytics {
  return {
    async listProperties(ctx) {
      type PropertySummary = { property?: string; displayName?: string; display_name?: string };
      type AccountSummary = { propertySummaries?: PropertySummary[]; property_summaries?: PropertySummary[] };
      const data = await executeTool<{ accountSummaries?: AccountSummary[]; account_summaries?: AccountSummary[] }>(deps, {
        action: COMPOSIO_GA4.listAccountSummaries, parameters: {}, userId: ctx.orgId,
      });
      const summaries = data?.accountSummaries ?? data?.account_summaries ?? [];
      return summaries.flatMap((account) => (account.propertySummaries ?? account.property_summaries ?? []).flatMap((property) => {
        const propertyId = property.property?.match(/^properties\/(\d{4,20})$/)?.[1];
        const displayName = property.displayName ?? property.display_name;
        return propertyId && displayName ? [{ propertyId, displayName }] : [];
      }));
    },
    async listKeyEvents(propertyId, ctx) {
      const data = await executeTool<{ keyEvents?: { eventName?: string; event_name?: string }[]; key_events?: { eventName?: string; event_name?: string }[] }>(deps, {
        action: COMPOSIO_GA4.listKeyEvents, parameters: { parent: `properties/${propertyId}`, pageSize: 100 }, userId: ctx.orgId,
      });
      return (data?.keyEvents ?? data?.key_events ?? []).map((event) => event.eventName ?? event.event_name ?? "")
        .filter((name) => /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(name));
    },
    async runReport(params, ctx) {
      const data = await executeTool<{ rows?: { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] }[] }>(
        deps,
        {
          action: COMPOSIO_GA4.runReport,
          parameters: {
            property: `properties/${params.propertyId}`,
            dateRanges: params.dateRanges,
            dimensions: (params.dimensions ?? []).map((name) => ({ name })),
            metrics: (params.metrics ?? ["sessions"]).map((name) => ({ name })),
            dimensionFilter: params.dimensionFilter,
          },
          userId: ctx.orgId,
        },
      );
      const rows: Ga4ReportRow[] = [];
      for (const row of data?.rows ?? []) {
        const out: Ga4ReportRow = {};
        (params.dimensions ?? []).forEach((d, i) => {
          out[d] = row.dimensionValues?.[i]?.value ?? "";
        });
        (params.metrics ?? ["sessions"]).forEach((m, i) => {
          out[m] = Number(row.metricValues?.[i]?.value ?? 0);
        });
        rows.push(out);
      }
      return rows;
    },
    async getMetadata(propertyId, ctx) {
      return executeTool(deps, {
        action: COMPOSIO_GA4.getMetadata,
        parameters: { name: `properties/${propertyId}/metadata` },
        userId: ctx.orgId,
      });
    },
  };
}
