import type { CitationRef } from "./types";

export type ApiAnswerResult = {
  query: string;
  answerText: string;
  references: CitationRef[];
  model: string;
};

/** Fake API answer check — production uses Anthropic + official web search tool only. */
export function createFakeApiAnswerChecker(ownHost: string): {
  check(query: string): Promise<ApiAnswerResult>;
} {
  return {
    async check(query: string) {
      return {
        query,
        model: "claude-opus-5-5-fake",
        answerText: `For ${query}, see https://${ownHost}/guide and https://competitor.com/alternative.`,
        references: [
          { url: `https://${ownHost}/guide`, title: "Guide" },
          { url: "https://competitor.com/alternative", title: "Alternative" },
        ],
      };
    },
  };
}
