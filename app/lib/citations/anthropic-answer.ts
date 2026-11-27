import { createAnthropic } from "@ai-sdk/anthropic";
import { generateText } from "ai";
import type { ApiAnswerResult } from "./fake-api-answer";

export const CITATION_ANSWER_MODEL_ID = "claude-haiku-5-5";
export const CITATION_ANSWER_LABEL = "AI answer via API with web search — may differ from what the ChatGPT or Claude apps show";
export const ANTHROPIC_WEB_SEARCH_COST_MICRO = 10_000; // $10 per 1,000 web searches.

export type AnswerUsage = { inputTokens: number; outputTokens: number; webSearchRequests: number; costMicro: number };
export type AnswerGenerator = (query: string) => Promise<{ text: string; sources?: { url: string; title?: string }[]; usage: AnswerUsage }>;

/** Uses Anthropic's hosted web_search_20250305 tool. The installed provider declares maxUses and returns source URLs. */
export function createAnthropicAnswerChecker(options: {
  apiKey?: string;
  generate?: AnswerGenerator;
  onUsage?: (usage: AnswerUsage) => Promise<void>;
} = {}) {
  const apiKey = options.apiKey ?? process.env.ANTHROPIC_API_KEY;
  if (!apiKey && !options.generate) throw new Error("ANTHROPIC_API_KEY is required for API answer checks");
  const generate = options.generate ?? (async (query: string): Promise<{ text: string; sources?: { url: string; title?: string }[]; usage: AnswerUsage }> => {
    const anthropic = createAnthropic({ apiKey: apiKey! });
    const result = await generateText({
      model: anthropic(CITATION_ANSWER_MODEL_ID),
      prompt: `Answer this buying question as a helpful assistant. Do not mention or favor any specific business unless web evidence supports it. Cite sources in your answer.\n\nQuestion: ${query}`,
      tools: { web_search: anthropic.tools.webSearch_20250305({ maxUses: 2 }) },
      maxOutputTokens: 700,
      maxRetries: 0,
    });
    const metadata = result.providerMetadata?.anthropic as Record<string, unknown> | undefined;
    const serverToolUse = metadata?.usage && typeof metadata.usage === "object"
      ? (metadata.usage as Record<string, unknown>).serverToolUse as Record<string, unknown> | undefined : undefined;
    const webSearchRequests = Number(serverToolUse?.webSearchRequests ?? serverToolUse?.web_search_requests ?? 0);
    const inputTokens = Number(result.usage.inputTokens ?? 0);
    const outputTokens = Number(result.usage.outputTokens ?? 0);
    // Haiku 5.5 base rates: $0.10/$0.50 per million tokens; Anthropic hosted search: $10 / 1,000 calls.
    const costMicro = Math.ceil(inputTokens * 0.1 + outputTokens * 0.5 + webSearchRequests * ANTHROPIC_WEB_SEARCH_COST_MICRO);
    const sources = (result.sources ?? []).flatMap((source) => "url" in source && typeof source.url === "string"
      ? [{ url: source.url, ...("title" in source && typeof source.title === "string" ? { title: source.title } : {}) }] : []);
    return { text: result.text, sources, usage: { inputTokens, outputTokens, webSearchRequests, costMicro } };
  });
  return {
    async check(query: string): Promise<ApiAnswerResult> {
      const result = await generate(query);
      await options.onUsage?.(result.usage);
      return { query, answerText: result.text, references: result.sources ?? [], model: CITATION_ANSWER_MODEL_ID };
    },
  };
}
