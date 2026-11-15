import { describe, it, expect } from "vitest";
import { parseCitationRefs, urlsFromAnswerText } from "./parse";
import { createFakeDataProvider } from "@/lib/tools/data/fake";
import { runCitationCheckForQuery } from "./track";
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
  it("runs aio + api fakes", async () => {
    const data = createFakeDataProvider();
    const { aio, api } = await runCitationCheckForQuery("o", "s", "q", {
      data,
      ownHost: "example.com",
    });
    expect(aio.platform).toBe("google_aio");
    expect(api.disclaimer).toContain("API answer");
  });
});

describe("citation limits and batch", () => {
  it("enforces monthly cap", () => {
    const r = canRunCitationCheck("starter", 20);
    expect(r.allowed).toBe(false);
  });

  it("weekly batch stores checks", async () => {
    const store = createMemoryCitationStore();
    const summary = await runWeeklyCitationBatch({
      orgId: "o1",
      siteId: "s1",
      ownHost: "example.com",
      planId: "growth",
      checksThisMonth: 0,
      store,
      maxQueries: 1,
    });
    expect(summary.queriesChecked).toBe(1);
    expect((await store.listForSite("s1")).length).toBeGreaterThan(0);
  });
});
