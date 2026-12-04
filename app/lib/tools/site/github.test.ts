import { describe, it, expect, vi } from "vitest";
import { createGitHubConnector } from "./github";

describe("github client", () => {
  it("signs invoke", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const gh = createGitHubConnector({
      appBaseUrl: "https://app.example",
      owner: "acme",
      repo: "site",
      signingSecret: "secret",
      fetch: fetch as unknown as typeof fetch,
    });
    await gh.health();
    const headers = (fetch.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
    expect(headers["x-rankra-signature"]).toHaveLength(64);
  });
});
