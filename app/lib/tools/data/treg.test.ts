import { describe, it, expect, vi } from "vitest";
import { tregCall } from "./treg-client";
import { TREG_ENDPOINTS } from "./catalog";
import { createFakeDataProvider } from "./fake";
import { toUserError, mapTregHttpStatus } from "./errors";

describe("treg client", () => {
  it("maps 402 to budget", () => {
    expect(mapTregHttpStatus(402).code).toBe("budget");
    expect(toUserError(mapTregHttpStatus(402)).message).not.toMatch(/treg/i);
  });

  it("records cost header", async () => {
    const costs: number[] = [];
    const fakeFetch = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "X-Treg-Cost-Micro": "1500" },
      }),
    );
    const res = await tregCall(
      TREG_ENDPOINTS.keywordVolume,
      { keywords: ["seo"] },
      { orgId: "org_1", siteId: "site_1" },
      { token: "test", fetch: fakeFetch as unknown as typeof fetch, onCost: (r) => costs.push(r.costMicro) },
    );
    expect(res.costMicro).toBe(1500);
    expect(costs).toEqual([1500]);
    expect(fakeFetch.mock.calls[0][0]).toContain("/call/dataforseo.google.keywords.volume");
    const headers = (fakeFetch.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
    expect(headers["X-Treg-Meta"]).toContain("org_1");
    expect(headers["X-Treg-Token"]).toBe("test");
  });
});

describe("fake data provider", () => {
  it("returns deterministic keyword volume", async () => {
    const p = createFakeDataProvider();
    const rows = await p.keywordVolume(["a"], { orgId: "o" });
    expect(rows[0].volume).toBe(100);
  });
});
