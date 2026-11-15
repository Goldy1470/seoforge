import { NextResponse } from "next/server";
import { buildReportMode } from "@/lib/report";
import { fetchPageForAudit, PageFetchError } from "@/lib/report/fetch-page";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { url?: string; html?: string; email?: string };
  const url = body.url?.trim();
  if (!url) return NextResponse.json({ error: "Enter a website address." }, { status: 400 });

  try {
    // `html` lets callers audit markup they already hold; otherwise fetch the live page.
    const page = body.html ? { url, html: body.html, headers: {} } : await fetchPageForAudit(url);
    const result = buildReportMode(page);
    return NextResponse.json({
      ...result,
      lead: body.email ? { email: body.email, captured: true } : undefined,
      bundle: undefined,
      bundleAvailable: true,
    });
  } catch (err) {
    if (err instanceof PageFetchError) return NextResponse.json({ error: err.message }, { status: err.status });
    return NextResponse.json({ error: "The audit failed. Try again in a moment." }, { status: 500 });
  }
}
