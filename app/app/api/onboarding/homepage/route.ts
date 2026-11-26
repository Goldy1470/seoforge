import { NextResponse } from "next/server";
import { z } from "zod";
import { extractPage } from "@/lib/core/parse/extract";
import { createServiceClient } from "@/lib/db/client";
import { requireOnboardingOrg } from "@/lib/onboarding/auth";
import { normalizeSiteUrl } from "@/lib/onboarding/pairing";
import { safeFetch } from "@/lib/tools/fetch";

const Body = z.object({ siteId: z.string().uuid() });

function publicHost(host: string): boolean {
  const value = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (value === "localhost" || value.endsWith(".localhost") || value.endsWith(".local") || value.endsWith(".internal") || value === "::1") return false;
  if (/^(10\.|127\.|169\.254\.|192\.168\.|0\.)/.test(value) || /^172\.(1[6-9]|2\d|3[01])\./.test(value)) return false;
  return true;
}

export async function POST(req: Request) {
  const owner = await requireOnboardingOrg();
  if ("error" in owner) return NextResponse.json({ error: owner.error }, { status: owner.status });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "A saved site is required" }, { status: 400 });
  const db = createServiceClient();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  const { data: site } = await db.from("sites").select("url").eq("id", body.data.siteId).eq("org_id", owner.orgId).maybeSingle();
  if (!site) return NextResponse.json({ error: "Site not found" }, { status: 404 });

  let url: string;
  try { url = normalizeSiteUrl(site.url); } catch { return NextResponse.json({ error: "Invalid site URL" }, { status: 400 }); }
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || !publicHost(parsed.hostname)) return NextResponse.json({ error: "Homepage details require a public HTTPS site" }, { status: 400 });

  let fetched: Awaited<ReturnType<typeof safeFetch>>;
  try {
    fetched = await safeFetch(url, { timeoutMs: 10_000, maxBytes: 1_000_000, maxRedirects: 3, accept: ["text/html", "application/xhtml+xml"] });
  } catch {
    return NextResponse.json({ error: "Homepage details could not be loaded. You can enter them yourself." }, { status: 502 });
  }
  if (new URL(fetched.url).host.toLowerCase() !== parsed.host.toLowerCase()) return NextResponse.json({ error: "Homepage redirected to a different site." }, { status: 502 });
  if (fetched.status < 200 || fetched.status >= 300) return NextResponse.json({ error: "Homepage details could not be loaded." }, { status: 502 });
  const page = extractPage(fetched.text);
  return NextResponse.json({ title: page.title ?? "", metaDesc: page.metaDesc ?? "" });
}