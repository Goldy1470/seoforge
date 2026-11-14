import { describe, it, expect, vi } from "vitest";
import { safeFetch, FetchError } from "./safe-fetch";

describe("safeFetch", () => {
  it("follows one redirect with re-check", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response("", { status: 302, headers: { Location: "https://example.com/final" } }))
      .mockResolvedValueOnce(new Response("<html>ok</html>", { status: 200, headers: { "content-type": "text/html" } }));
    const resolve = vi.fn(async () => ["93.184.216.34"]);
    const res = await safeFetch("https://example.com/start", { fetch: fetch as unknown as typeof fetch, resolveHost: resolve });
    expect(res.text).toContain("ok");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("rejects private resolved ip", async () => {
    const fetch = vi.fn();
    await expect(
      safeFetch("https://evil.com/", {
        fetch: fetch as unknown as typeof fetch,
        resolveHost: async () => ["127.0.0.1"],
      }),
    ).rejects.toBeInstanceOf(FetchError);
    expect(fetch).not.toHaveBeenCalled();
  });
});
