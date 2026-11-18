import { describe, expect, it } from "vitest";
import { createSiteConnector, createReportModeConnector, UnknownSitePlatformError } from "./factory";
import type { SiteContext } from "../../agent/context";

function context(platform: string | null, secret: Record<string, unknown> | null = { signingSecret: "test-secret" }): SiteContext {
  const connection = secret ? {
    id: "conn_1", org_id: "org_1", site_id: "site_1", connector_type: platform ?? "custom",
    vault_secret_id: "test-vault-id", status: "active", created_at: "2026-01-01T00:00:00Z",
  } : null;
  return {
    orgId: "org_1", siteId: "site_1",
    site: { id: "site_1", org_id: "org_1", url: "https://merchant.example.test/", platform, status: "active", settings: { shop_domain: "merchant.example.test", platform_site_id: "site_api_id", owner: "owner", repo: "repo" }, created_at: "2026-01-01T00:00:00Z" },
    settings: { autonomy: "approve_all", protectedPaths: [], topicsToAvoid: [], brandVoiceNotes: "", weeklyChangeCap: 5, dryRun: true, killSwitch: false },
    plan: { id: "starter", limits: { pages_fetched: 200 } },
    connections: connection ? [connection] : [], siteConnection: connection,
    siteConnectionSecret: secret, gscConnection: null,
  };
}

describe("site connector factory", () => {
  it.each(["wordpress", "shopify", "webflow", "wix", "github"])("constructs the %s connector from server context", (platform) => {
    const previous = process.env.NEXT_PUBLIC_SITE_URL;
    process.env.NEXT_PUBLIC_SITE_URL = "https://app.example.test";
    try {
      expect(createSiteConnector(context(platform)).detect).toBeTypeOf("function");
    } finally {
      if (previous === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
      else process.env.NEXT_PUBLIC_SITE_URL = previous;
    }
  });

  it("uses report mode when a supported platform is not connected", async () => {
    const connector = createSiteConnector(context("wordpress", null));
    expect((await connector.setSeoFields({ id: "1", kind: "page" }, { title: "draft" }, "AUTO")).status).toBe("skipped");
    expect((await connector.health()).details).toEqual({ mode: "report" });
    expect(await connector.listContent()).toEqual([]);
  });

  it("exposes report mode directly for unsupported custom sites", async () => {
    expect((await createReportModeConnector().health()).details).toEqual({ mode: "report" });
  });

  it("throws a typed error for an unknown platform", () => {
    expect(() => createSiteConnector(context("unknown_cms"))).toThrow(UnknownSitePlatformError);
  });
});
