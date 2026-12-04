import type { CitationCheckRecord } from "./types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireOrgId } from "@/lib/db/scope";

export interface CitationStore {
  insertMany(rows: CitationCheckRecord[]): Promise<void>;
  listForSite(siteId: string, limit?: number): Promise<CitationCheckRecord[]>;
}

export function createMemoryCitationStore(): CitationStore {
  const rows: CitationCheckRecord[] = [];
  return {
    async insertMany(batch) {
      rows.push(...batch);
    },
    async listForSite(siteId, limit = 100) {
      return rows.filter((r) => r.siteId === siteId).slice(-limit);
    },
  };
}

export function createSupabaseCitationStore(client: SupabaseClient, orgId: string): CitationStore {
  const org = requireOrgId({ orgId });
  return {
    async insertMany(rows) {
      if (rows.some((row) => row.orgId !== org)) throw new Error("citation row organization scope mismatch");
      const { error } = await client.from("ai_citation_checks").insert(rows.map((row) => ({
        org_id: org,
        site_id: row.siteId,
        query: row.query,
        result: { ...row.result, platform: row.platform, cost_micro: row.costMicro },
        created_at: row.createdAt,
      })));
      if (error) throw new Error(error.message);
      // Provider clients record their own real costs; only store explicit extra costs here.
      const costs = rows.filter((row) => row.costMicro > 0).map((row) => ({
        org_id: org,
        site_id: row.siteId,
        provider: "ai_citation_check",
        operation: row.platform,
        cost_micro: row.costMicro,
        meta: { query: row.query },
      }));
      if (costs.length) {
        const { error: costError } = await client.from("provider_costs").insert(costs);
        if (costError) throw new Error(costError.message);
      }
    },
    async listForSite(siteId, limit = 100) {
      const { data, error } = await client.from("ai_citation_checks").select("query,result,created_at")
        .eq("org_id", org).eq("site_id", siteId).order("created_at", { ascending: false }).limit(limit);
      if (error) throw new Error(error.message);
      return (data ?? []).flatMap((row) => {
        const result = row.result && typeof row.result === "object" ? row.result as Record<string, unknown> : {};
        const platform = result.platform;
        if (platform !== "google_aio" && platform !== "api_answer") return [];
        const parsed = { ...result };
        delete parsed.platform;
        const costMicro = parsed.cost_micro;
        delete parsed.cost_micro;
        return [{
          id: `${platform}:${row.created_at}:${row.query}`,
          orgId: org,
          siteId,
          query: row.query,
          platform,
          result: parsed as CitationCheckRecord["result"],
          costMicro: typeof costMicro === "number" ? costMicro : 0,
          createdAt: row.created_at,
        }];
      });
    },
  };
}
