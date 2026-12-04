import { createServiceClient } from "@/lib/db/client";
import { findActiveComposioAccount } from "@/lib/onboarding/composio-connections";
import { createComposioGa4 } from "@/lib/tools/google/composio";

export async function verifiedGa4ForSite(orgId: string, siteId: string) {
  const apiKey = process.env.COMPOSIO_API_KEY;
  const authConfigId = process.env.COMPOSIO_GA4_AUTH_CONFIG_ID;
  const db = createServiceClient();
  if (!apiKey || !authConfigId || !db) return { error: "Google Analytics connection is unavailable.", status: 503 as const };
  const { data: site, error: siteError } = await db.from("sites").select("id").eq("org_id", orgId).eq("id", siteId).maybeSingle();
  if (siteError || !site) return { error: "Site not found.", status: 404 as const };
  const { data: connection, error: connectionError } = await db.from("site_connections").select("id")
    .eq("org_id", orgId).eq("site_id", siteId).eq("connector_type", "ga4").eq("status", "active").maybeSingle();
  if (connectionError) return { error: "Could not check the Google Analytics connection.", status: 503 as const };
  if (!connection) return { error: "Connect Google Analytics and finish account verification first.", status: 409 as const };
  const account = await findActiveComposioAccount({ apiKey, userId: orgId, authConfigId });
  if (!account) return { error: "Google Analytics is no longer active. Reconnect the account, then try again.", status: 409 as const };
  return { analytics: createComposioGa4({ apiKey }), orgId, siteId };
}
