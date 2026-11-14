import { describe, it, expect } from "vitest";
import { rollupUsage } from "./usage";

describe("usage rollup", () => {
  it("sums provider and llm meters", () => {
    const u = rollupUsage({ dataSpendMicro: 1_000, llmTokens: 500, pagesFetched: 3 });
    expect(u.dataSpendMicro).toBe(1_000);
    expect(u.llmTokens).toBe(500);
    expect(u.pagesFetched).toBe(3);
  });
});
