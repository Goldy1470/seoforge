import { describe, expect, it, vi } from "vitest";
import { createAnthropicAnswerChecker, CITATION_ANSWER_LABEL, CITATION_ANSWER_MODEL_ID } from "./anthropic-answer";

describe("Anthropic citation answer checker", () => {
  it("uses the injected model, returns cited URLs, and records token and search costs without live calls", async () => {
    const generate = vi.fn(async () => ({ text: "Use Example Co.", sources: [{ url: "https://example.com/guide", title: "Guide" }],
      usage: { inputTokens: 100, outputTokens: 20, webSearchRequests: 1, costMicro: 10_020 } }));
    const onUsage = vi.fn();
    const checker = createAnthropicAnswerChecker({ generate, onUsage });
    const result = await checker.check("Where can I find a local guide?");
    expect(result.model).toBe(CITATION_ANSWER_MODEL_ID);
    expect(result.references).toEqual([{ url: "https://example.com/guide", title: "Guide" }]);
    expect(onUsage).toHaveBeenCalledWith(expect.objectContaining({ webSearchRequests: 1 }));
    expect(CITATION_ANSWER_LABEL).toContain("may differ from what the ChatGPT or Claude apps show");
  });
});
