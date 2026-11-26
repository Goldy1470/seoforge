import { describe, it, expect } from "vitest";
import { parseCitationRefs, urlsFromAnswerText } from "./parse";
import { createFakeDataProvider } from "@/lib/tools/data/fake";
import { runCitationCheckForQuery, toCheckRecords } from "./track";
import { createFakeApiAnswerChecker } from "./fake-api-answer";
import { createFakeGsc } from "@/lib/tools/google/fake";
import { canRunCitationCheck } from "./limits";
import { createMemoryCitationStore } from "./store";
import { runWeeklyCitationBatch } from "./orchestrate";

describe("citation parse", () => {
  it("finds first own mention", () => {
    const r = parseCitationRefs({
      query: "best tool",
      platform: "google_aio",
      ownHost: "example.com",
      references: [
        { url: "https://other.com" },
        { url: "https://www.example.com/page" },
      ],
    });
    expect(r.firstMentionPosition).toBe(2);
    expect(r.ownDomainCount).toBe(1);
  });

  it("parses urls from api text", () => {
    expect(urlsFromAnswerText("See https://example.com/a").length).toBe(1);
  });
});

describe("citation track", () => {
  it("checks only the sources that are configured", async () => {
    const data = createFakeDataProvider();
    const both = await runCitationCheckForQuery("o", "s", "q", {
      data,
      apiAnswer: createFakeApiAnswerChecker("example.com"),
      ownHost: "example.com",
    });
    expect(both.aio?.platform).toBe("google_aio");
    expect(both.api?.disclaimer).toContain("API answer");

    const aioOnly = await runCitationCheckForQuery("o", "s", "q", { data, ownHost: "example.com" });
    expect(aioOnly.api).toBeNull();
    expect(toCheckRecords("o", "s", "q", aioOnly).map((r) => r.platform)).toEqual(["google_aio"]);
  });
});

describe("citation limits and batch", () => {
  it("enforces monthly cap", () => {
    const r = canRunCitationCheck("starter", 20);
    expect(r.allowed).toBe(false);
  });

  const base = {
    orgId: "o1",
    siteId: "s1",
    siteUrl: "https://example.com/",
    planId: "growth",
    checksThisMonth: 0,
  };
  const now = new Date("2026-11-20T00:00:00Z");

  it("checks questions from Search Console and the owner's tracked list", async () => {
    const store = createMemoryCitationStore();
    const asked: { startDate: string; endDate: string }[] = [];
    const gsc = createFakeGsc();
    const spyGsc = {
      ...gsc,
      searchAnalyticsQuery: async (params: Parameters<typeof gsc.searchAnalyticsQuery>[0], ctx: Parameters<typeof gsc.searchAnalyticsQuery>[1]) => {
        asked.push({ startDate: params.startDate, endDate: params.endDate });
        return gsc.searchAnalyticsQuery(params, ctx);
      },
    };
    const summary = await runWeeklyCitationBatch({
      ...base,
      store,
      deps: { data: createFakeDataProvider(), gsc: spyGsc, trackedQuestions: ["how much does a wedding cake cost"], now },
    });
    expect(summary.blocked).toBeUndefined();
    expect(summary.queriesChecked).toBe(2);
    expect(summary.sources).toEqual({ googleAiOverviews: true, apiAnswers: false, searchConsole: true });
    const queries = (await store.listForSite("s1")).map((r) => r.query).sort();
    expect(queries).toEqual(["how much does a wedding cake cost", "test query"]);
    expect(asked[0]!.endDate < "2026-11-20").toBe(true);
    expect(asked[0]!.startDate.startsWith("2025")).toBe(false);
  });

  it("never invents a source or a question", async () => {
    const store = createMemoryCitationStore();
    const noSource = await runWeeklyCitationBatch({ ...base, store, deps: { trackedQuestions: ["q"] } });
    expect(noSource.blocked).toMatch(/No AI answer source/);
    const noQuestions = await runWeeklyCitationBatch({ ...base, store, deps: { data: createFakeDataProvider() } });
    expect(noQuestions.blocked).toMatch(/No questions to check/);
    expect(await store.listForSite("s1")).toHaveLength(0);
  });

  it("stops at the monthly check limit", async () => {
    const store = createMemoryCitationStore();
    const tracked = Array.from({ length: 5 }, (_, i) => `question ${i}`);
    const summary = await runWeeklyCitationBatch({
      ...base,
      planId: "starter",
      checksThisMonth: 18,
      store,
      deps: { data: createFakeDataProvider(), trackedQuestions: tracked },
    });
    expect(summary.checksUsed).toBe(2);
    expect(summary.notes.join(" ")).toMatch(/limit was reached/);
  });
});
