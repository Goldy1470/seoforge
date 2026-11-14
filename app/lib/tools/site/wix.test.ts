import { describe, it, expect, vi } from "vitest";
import { createWixConnector } from "./wix";

describe("wix client", () => {
  it("signs health", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const wix = createWixConnector({
      appBaseUrl: "https://app.example",
      siteId: "s1",
      signingSecret: "secret",
      fetch: fetch as unknown as typeof fetch,
    });
    await wix.health();
    const h = (fetch.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
    expect(h["x-rankra-signature"]).toHaveLength(64);
  });
});
