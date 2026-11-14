import { NextResponse } from "next/server";
import { detectPlatform } from "@/lib/core/platform/detect";

function platformFromUrl(url: string) {
  const u = url.toLowerCase();
  if (u.includes("wordpress") || u.includes(".wp.")) return "wordpress" as const;
  if (u.includes("myshopify.com")) return "shopify" as const;
  if (u.includes("webflow.io")) return "webflow" as const;
  if (u.includes("wixsite.com")) return "wix" as const;
  return detectPlatform("<html></html>", {});
}

export async function POST(req: Request) {
  const body = (await req.json()) as { url?: string; html?: string };
  if (!body.url) return NextResponse.json({ error: "url required" }, { status: 400 });
  const platform = body.html ? detectPlatform(body.html) : platformFromUrl(body.url);
  return NextResponse.json({ platform, url: body.url });
}
