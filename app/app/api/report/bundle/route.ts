import { NextResponse } from "next/server";
import { z } from "zod";
import { buildReportMode } from "@/lib/report";
import { PageFetchError } from "@/lib/report/fetch-page";
import { admitPublicRequest, fetchPublicPage, PublicGuardError, readPublicJson } from "@/lib/observability/public-guard";
import { logApplicationError, requestIdFrom } from "@/lib/observability/logger";

const Body = z.object({ url: z.string().trim().min(1).max(2048), html: z.string().max(500_000).optional() });

export async function POST(req: Request) {
  const requestId = requestIdFrom(req);
  try {
    await admitPublicRequest(req, requestId);
    const parsed = Body.safeParse(await readPublicJson(req));
    if (!parsed.success) return NextResponse.json({ error: "Enter a website address." }, { status: 400, headers: { "x-request-id": requestId } });
    const { url, html } = parsed.data;
    const page = html ? { url, html, headers: {} } : await fetchPublicPage(req, url, requestId);
    const result = buildReportMode(page);
    return NextResponse.json({ files: result.bundle, platform: result.platform }, { headers: { "x-request-id": requestId } });
  } catch (err) {
    if (err instanceof PublicGuardError) return NextResponse.json({ error: err.message }, {
      status: err.status,
      headers: { "x-request-id": requestId, ...(err.retryAfterSeconds ? { "retry-after": String(err.retryAfterSeconds) } : {}) },
    });
    if (err instanceof PageFetchError) return NextResponse.json({ error: err.message }, { status: err.status, headers: { "x-request-id": requestId } });
    logApplicationError(err, { requestId, route: "/api/report/bundle" });
    return NextResponse.json({ error: "Could not build the fix bundle." }, { status: 500, headers: { "x-request-id": requestId } });
  }
}
