import { NextResponse } from "next/server";
import { z } from "zod";
import { detectPlatform } from "@/lib/core/platform/detect";
import { admitPublicRequest, PublicGuardError, readPublicJson } from "@/lib/observability/public-guard";
import { logApplicationError, requestIdFrom } from "@/lib/observability/logger";

const Body = z.object({ url: z.string().trim().min(1).max(2048), html: z.string().max(500_000).optional() });

function platformFromUrl(url: string) {
  const u = url.toLowerCase();
  if (u.includes("wordpress") || u.includes(".wp.")) return "wordpress" as const;
  if (u.includes("myshopify.com")) return "shopify" as const;
  if (u.includes("webflow.io")) return "webflow" as const;
  if (u.includes("wixsite.com")) return "wix" as const;
  return detectPlatform("<html></html>", {});
}

export async function POST(req: Request) {
  const requestId = requestIdFrom(req);
  try {
    await admitPublicRequest(req, requestId);
    const parsed = Body.safeParse(await readPublicJson(req));
    if (!parsed.success) return NextResponse.json({ error: "url required" }, { status: 400, headers: { "x-request-id": requestId } });
    const { url, html } = parsed.data;
    const platform = html ? detectPlatform(html) : platformFromUrl(url);
    return NextResponse.json({ platform, url }, { headers: { "x-request-id": requestId } });
  } catch (err) {
    if (err instanceof PublicGuardError) return NextResponse.json({ error: err.message }, {
      status: err.status,
      headers: { "x-request-id": requestId, ...(err.retryAfterSeconds ? { "retry-after": String(err.retryAfterSeconds) } : {}) },
    });
    logApplicationError(err, { requestId, route: "/api/onboarding/detect" });
    return NextResponse.json({ error: "Could not detect the platform." }, { status: 500, headers: { "x-request-id": requestId } });
  }
}
