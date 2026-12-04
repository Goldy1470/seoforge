import { describe, it, expect, vi } from "vitest";
import { createShopifyConnector } from "./shopify";

describe("shopify connector client signing", () => {
  it("sends signed invoke", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const shopify = createShopifyConnector({
      appBaseUrl: "https://app.rankra.example",
      shopDomain: "demo.myshopify.com",
      signingSecret: "secret",
      fetch: fetch as unknown as typeof fetch,
    });
    const h = await shopify.health();
    expect(h.ok).toBe(true);
    const init = fetch.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)["x-rankra-signature"]).toHaveLength(64);
  });
});
