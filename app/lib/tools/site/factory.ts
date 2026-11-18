import { createGitHubConnector } from "./github";
import { createShopifyConnector } from "./shopify";
import { createWebflowConnector } from "./webflow";
import { createWixConnector } from "./wix";
import { createWordPressConnector } from "./wordpress";
import type { SiteConnector, SitePlatform, WriteResult } from "./types";
import type { SiteContext } from "../../agent/context";

export class UnknownSitePlatformError extends Error {
  constructor(platform: string | null) {
    super(`Unsupported site platform: ${platform ?? "missing"}`);
    this.name = "UnknownSitePlatformError";
  }
}

export class InvalidSiteConnectionError extends Error {
  constructor(platform: string, field: string) {
    super(`The ${platform} connection is missing ${field}`);
    this.name = "InvalidSiteConnectionError";
  }
}

function settings(context: SiteContext) {
  return context.site.settings && typeof context.site.settings === "object" ? context.site.settings as Record<string, unknown> : {};
}

function connectionValues(context: SiteContext): Record<string, unknown> {
  const raw = context.siteConnectionSecret;
  if (typeof raw === "string") return { signingSecret: raw };
  return raw ?? {};
}

function required(platform: string, values: Record<string, unknown>, key: string, fallback?: unknown): string {
  const snakeKey = key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
  const value = values[key] ?? values[snakeKey] ?? fallback;
  if (typeof value !== "string" || !value.trim()) throw new InvalidSiteConnectionError(platform, key);
  return value;
}

function reportMode(): SiteConnector {
  const skipped = (changeId: string): WriteResult => ({ changeId, status: "skipped" });
  return {
    detect: async () => "custom",
    listContent: async () => [],
    getContent: async () => ({}),
    getSeoFields: async () => ({}),
    setSeoFields: async () => skipped("report_mode"),
    setAltText: async () => skipped("report_mode"),
    setSchema: async () => skipped("report_mode"),
    setRobotsRules: async () => skipped("report_mode"),
    setLlmsTxt: async () => skipped("report_mode"),
    createDraft: async () => skipped("report_mode"),
    publishApproved: async (changeId) => skipped(changeId),
    setRedirect: async () => skipped("report_mode"),
    revert: async (changeId) => skipped(changeId),
    health: async () => ({ ok: true, details: { mode: "report" } }),
  };
}

function appBaseUrl(): string {
  const value = process.env.NEXT_PUBLIC_SITE_URL;
  if (!value) throw new InvalidSiteConnectionError("app", "NEXT_PUBLIC_SITE_URL");
  return value;
}

export function createSiteConnector(context: SiteContext): SiteConnector {
  if (typeof window !== "undefined" || typeof process === "undefined" || !process.versions?.node) {
    throw new Error("Site connectors are available only in the server runtime");
  }
  const rawPlatform = context.site.platform?.toLowerCase() ?? null;
  if (rawPlatform === "custom") return reportMode();
  if (!rawPlatform || !["wordpress", "shopify", "webflow", "wix", "github"].includes(rawPlatform)) {
    throw new UnknownSitePlatformError(context.site.platform);
  }
  if (!context.siteConnection || !context.siteConnectionSecret) return reportMode();

  const values = connectionValues(context);
  const siteSettings = settings(context);
  switch (rawPlatform as SitePlatform) {
    case "wordpress":
      return createWordPressConnector({
        siteUrl: context.site.url,
        signingSecret: required(rawPlatform, values, "signingSecret"),
      });
    case "shopify":
      return createShopifyConnector({
        appBaseUrl: appBaseUrl(),
        shopDomain: required(rawPlatform, values, "shopDomain", siteSettings.shop_domain ?? siteSettings.shopDomain),
        signingSecret: required(rawPlatform, values, "signingSecret"),
      });
    case "webflow":
      return createWebflowConnector({
        appBaseUrl: appBaseUrl(),
        siteId: required(rawPlatform, values, "siteId", siteSettings.platform_site_id ?? siteSettings.siteId),
        signingSecret: required(rawPlatform, values, "signingSecret"),
      });
    case "wix":
      return createWixConnector({
        appBaseUrl: appBaseUrl(),
        siteId: required(rawPlatform, values, "siteId", siteSettings.platform_site_id ?? siteSettings.siteId),
        signingSecret: required(rawPlatform, values, "signingSecret"),
      });
    case "github":
      return createGitHubConnector({
        appBaseUrl: appBaseUrl(),
        owner: required(rawPlatform, values, "owner", siteSettings.github_owner ?? siteSettings.owner),
        repo: required(rawPlatform, values, "repo", siteSettings.github_repo ?? siteSettings.repo),
        signingSecret: required(rawPlatform, values, "signingSecret"),
      });
    default:
      throw new UnknownSitePlatformError(context.site.platform);
  }
}

export { reportMode as createReportModeConnector };
