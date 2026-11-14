import { NextResponse } from "next/server";
import { auditPage, auditContextFromHtml } from "@/lib/core/rubric";

const SAMPLE = `<html><head><title>Baseline page</title><meta name="description" content="${"x".repeat(100)}"><link rel="canonical" href="https://example.com/"></head><body><h1>Title</h1><h2>a</h2><h2>b</h2><h2>c</h2></body></html>`;

export async function POST(req: Request) {
  const body = (await req.json()) as { url?: string; html?: string };
  const url = body.url ?? "https://example.com/";
  const ctx = auditContextFromHtml(body.html ?? SAMPLE, { url });
  const report = auditPage(ctx);
  const score = report.score.total_score;
  const summary = [
    `Baseline audit for ${url}`,
    `Rubric total: ${score == null ? "n/a" : (score * 100).toFixed(1) + "%"}`,
    `Signals evaluated: ${report.signals.length}`,
    `Deferred (LLM): ${report.deferred.length}`,
  ].join("\n");
  return NextResponse.json({ summary, score });
}
