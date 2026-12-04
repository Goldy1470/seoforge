import type { SupabaseClient } from "@supabase/supabase-js";
import { requireOrgId } from "../scope";
import type { SiteRow } from "../types";

export function createSiteRepo(client: SupabaseClient) {
  return {
    async list(orgId: string, limit = 100): Promise<SiteRow[]> {
      const org = requireOrgId({ orgId });
      const { data, error } = await client.from("sites").select("id,org_id,url,platform,status,settings,created_at")
        .eq("org_id", org).limit(limit);
      if (error) throw new Error(error.message);
      return (data ?? []) as SiteRow[];
    },
    async get(orgId: string, siteId: string): Promise<SiteRow | null> {
      const org = requireOrgId({ orgId });
      const { data, error } = await client.from("sites").select("id,org_id,url,platform,status,settings,created_at")
        .eq("org_id", org).eq("id", siteId).maybeSingle();
      if (error) throw new Error(error.message);
      return data as SiteRow | null;
    },
    async updateSettings(orgId: string, siteId: string, settings: Record<string, unknown>): Promise<SiteRow | null> {
      const org = requireOrgId({ orgId });
      const { data, error } = await client.from("sites").update({ settings }).eq("org_id", org).eq("id", siteId)
        .select("id,org_id,url,platform,status,settings,created_at").maybeSingle();
      if (error) throw new Error(error.message);
      return data as SiteRow | null;
    },
  };
}
