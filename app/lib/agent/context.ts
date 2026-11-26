import { emptyBusinessProfile, parseBusinessProfile, type BusinessProfile } from "../business-profile";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_PLANS, planById } from "../tools/billing/plans";
import type { PlanLimits } from "../tools/billing/types";
import { requireOrgId } from "../db/scope";
import { createServiceClient } from "../db/client";
import type { SiteRow } from "../db/types";

export type SiteConnection = {
  id: string;
  org_id: string;
  site_id: string;
  connector_type: string;
  vault_secret_id: string | null;
  status: string;
  created_at: string;
};

export type SiteContext = {
  orgId: string;
  siteId: string;
  site: SiteRow;
  businessProfile: BusinessProfile;
  settings: {
    autonomy: "approve_all" | "auto_low" | "auto_all_auto";
    protectedPaths: string[];
    topicsToAvoid: string[];
    brandVoiceNotes: string;
    weeklyChangeCap: number;
    dryRun: boolean;
    killSwitch: boolean;
  };
  plan: { id: string; limits: PlanLimits };
  connections: SiteConnection[];
  siteConnection: SiteConnection | null;
  siteConnectionSecret: Record<string, unknown> | string | null;
  gscConnection: SiteConnection | null;
};

export class SiteContextError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SiteContextError";
  }
}

export type SiteContextDeps = {
  client?: SupabaseClient | null;
  decryptSecret?: (secretId: string) => Promise<string>;
};

function assertServerRuntime(): void {
  if (typeof window !== "undefined" || typeof process === "undefined" || !process.versions?.node) {
    throw new SiteContextError("Site context and Vault secrets are available only in the server runtime");
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function settingString(settings: Record<string, unknown>, key: string, fallback: string): string {
  return typeof settings[key] === "string" ? settings[key] as string : fallback;
}

function settingBoolean(settings: Record<string, unknown>, key: string, fallback: boolean): boolean {
  return typeof settings[key] === "boolean" ? settings[key] as boolean : fallback;
}

function settingNumber(settings: Record<string, unknown>, key: string, fallback: number): number {
  const value = settings[key];
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
}

function defaultDecrypt(client: SupabaseClient) {
  return async (secretId: string): Promise<string> => {
    const { data, error } = await client.rpc("read_site_connection_secret", { p_secret_id: secretId });
    if (error) throw new SiteContextError(`Could not read the site connection secret: ${error.message}`);
    if (typeof data !== "string") throw new SiteContextError("The site connection secret is missing from Vault");
    return data;
  };
}

function parseSecret(secret: string): Record<string, unknown> | string {
  try {
    const parsed: unknown = JSON.parse(secret);
    if (typeof parsed === "string") return parsed;
    return asRecord(parsed);
  } catch {
    return secret;
  }
}

function active(connection: SiteConnection): boolean {
  return connection.status === "active" || connection.status === "connected";
}

function isGscConnection(connection: SiteConnection): boolean {
  return /^(gsc|google_search_console|composio_gsc)$/i.test(connection.connector_type);
}

function isSiteConnection(connection: SiteConnection, platform: string | null): boolean {
  if (!platform) return false;
  const aliases: Record<string, string[]> = {
    wordpress: ["wordpress", "wp"], shopify: ["shopify"], webflow: ["webflow"],
    wix: ["wix"], github: ["github", "github_pages"],
  };
  return (aliases[platform.toLowerCase()] ?? [platform.toLowerCase()])
    .includes(connection.connector_type.toLowerCase());
}

export async function loadSiteContext(orgId: string, siteId: string, deps: SiteContextDeps = {}): Promise<SiteContext> {
  assertServerRuntime();
  const org = requireOrgId({ orgId });
  if (!siteId.trim()) throw new SiteContextError("site_id is required");
  const client = deps.client ?? createServiceClient();
  if (!client) throw new SiteContextError("Supabase service access is not configured");

  const { data: site, error: siteError } = await client.from("sites").select("id,org_id,url,platform,status,settings,created_at")
    .eq("org_id", org).eq("id", siteId).maybeSingle();
  if (siteError) throw new SiteContextError(`Could not load site context: ${siteError.message}`);
  if (!site) throw new SiteContextError("Site was not found for this organization");

  const { data: subscriptions, error: subscriptionsError } = await client.from("subscriptions").select("plan_id,status,created_at")
    .eq("org_id", org).in("status", ["active", "trialing", "past_due"]).order("created_at", { ascending: false }).limit(1);
  if (subscriptionsError) throw new SiteContextError(`Could not load plan subscription: ${subscriptionsError.message}`);
  const planId = subscriptions?.[0]?.plan_id ?? "starter";
  const { data: planRow, error: planError } = await client.from("plans").select("id,limits").eq("id", planId).maybeSingle();
  if (planError) throw new SiteContextError(`Could not load plan limits: ${planError.message}`);
  const fallbackPlan = planById(planId) ?? DEFAULT_PLANS[0]!;
  const plan = { id: planRow?.id ?? fallbackPlan.id, limits: asRecord(planRow?.limits ?? fallbackPlan.limits) as PlanLimits };

  const { data: connectionRows, error: connectionError } = await client.from("site_connections")
    .select("id,org_id,site_id,connector_type,vault_secret_id,status,created_at")
    .eq("org_id", org).eq("site_id", siteId).order("created_at", { ascending: false });
  if (connectionError) throw new SiteContextError(`Could not load site connections: ${connectionError.message}`);
  const connections = (connectionRows ?? []) as SiteConnection[];
  const siteConnection = connections.find((row) => active(row) && isSiteConnection(row, site.platform)) ?? null;
  const gscConnection = connections.find((row) => active(row) && isGscConnection(row)) ?? null;
  let siteConnectionSecret: SiteContext["siteConnectionSecret"] = null;
  if (siteConnection?.vault_secret_id) {
    const decrypt = deps.decryptSecret ?? defaultDecrypt(client);
    siteConnectionSecret = parseSecret(await decrypt(siteConnection.vault_secret_id));
  }

  const settings = asRecord(site.settings);
  const autonomy = settingString(settings, "autonomy", "approve_all");
  return {
    orgId: org,
    siteId,
    site: site as SiteRow,
    businessProfile: (() => { try { return parseBusinessProfile(settings, site.url); } catch { return emptyBusinessProfile(); } })(),
    settings: {
      autonomy: autonomy === "auto_low" || autonomy === "auto_all_auto" ? autonomy : "approve_all",
      protectedPaths: stringList(settings.protected_paths ?? settings.protectedPaths),
      topicsToAvoid: stringList(settings.topics_to_avoid ?? settings.topicsToAvoid),
      brandVoiceNotes: settingString(settings, "brand_voice_notes", settingString(settings, "brandVoiceNotes", "")),
      weeklyChangeCap: settingNumber(settings, "weekly_change_cap", plan.limits.changes_per_week ?? 0),
      dryRun: settingBoolean(settings, "dry_run", true),
      killSwitch: settingBoolean(settings, "kill_switch", false),
    },
    plan,
    connections,
    siteConnection,
    siteConnectionSecret,
    gscConnection,
  };
}
