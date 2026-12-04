import { describe, it, expect, vi } from "vitest";
import { createWebflowConnector } from "./webflow";

describe("webflow connector client", () => {
  it("signed health", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const wf = createWebflowConnector({
      appBaseUrl: "https://app.rankra.example",
      siteId: "site_1",
      signingSecret: "secret",
      fetch: fetch as unknown as typeof fetch,
    });
    expect((await wf.health()).ok).toBe(true);
    const headers = (fetch.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
    expect(headers["x-rankra-signature"]).toHaveLength(64);
  });
});
