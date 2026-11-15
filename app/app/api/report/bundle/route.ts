import { NextResponse } from "next/server";
import { buildReportMode } from "@/lib/report";

const SAMPLE = `<html><head><title>Scan</title></head><body><h1>H</h1></body></html>`;

export async function POST(req: Request) {
  const body = (await req.json()) as { url?: string; html?: string };
  const url = body.url?.trim();
  if (!url) return NextResponse.json({ error: "url required" }, { status: 400 });
  const result = buildReportMode({ url, html: body.html ?? SAMPLE });
  return NextResponse.json({ files: result.bundle, platform: result.platform });
}
