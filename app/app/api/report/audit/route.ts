import { NextResponse } from "next/server";
import { buildReportMode } from "@/lib/report";

const SAMPLE = `<html><head><title>Scan</title><meta name="description" content="Desc"><link rel="canonical" href="https://example.com/"></head><body><h1>H</h1></body></html>`;

export async function POST(req: Request) {
  const body = (await req.json()) as { url?: string; html?: string; email?: string };
  const url = body.url?.trim();
  if (!url) return NextResponse.json({ error: "url required" }, { status: 400 });
  try {
    new URL(url);
  } catch {
    return NextResponse.json({ error: "invalid url" }, { status: 400 });
  }
  const result = buildReportMode({
    url,
    html: body.html ?? SAMPLE,
  });
  return NextResponse.json({
    ...result,
    lead: body.email ? { email: body.email, captured: true } : undefined,
    bundle: undefined,
    bundleAvailable: true,
  });
}
