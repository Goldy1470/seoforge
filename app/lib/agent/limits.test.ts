import { describe, expect, it } from "vitest";
import { limitExceeded } from "./limits";

describe("run limit comparisons", () => {
  it("allows usage exactly at a cap and blocks usage above it", () => {
    const limits = { maxChanges: 2, maxPagesFetched: 10, maxLlmTokens: 100, maxDataSpendMicro: 50 };
    expect(limitExceeded({ changes: 0, pagesFetched: 10, llmTokens: 0, dataSpendMicro: 50 }, limits)).toBeNull();
    expect(limitExceeded({ changes: 0, pagesFetched: 11, llmTokens: 0, dataSpendMicro: 0 }, limits)).toBe("Max pages fetched");
  });
});
