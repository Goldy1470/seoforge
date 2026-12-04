import { NextResponse } from "next/server";
import { z } from "zod";
import { createServiceClient } from "@/lib/db/client";
import { requireOnboardingOrg } from "@/lib/onboarding/auth";
import { normalizeSiteUrl } from "@/lib/onboarding/pairing";
import { recordProductEvent } from "@/lib/analytics/product-events";

const Body = z.object({ url: z.string().url().max(2048), platform: z.string().min(1).max(40), auditUrl: z.string().url().max(2048).optional() });
export async function GET() {
  const owner = await requireOnboardingOrg();
  if ("error" in owner) return NextResponse.json({ error: owner.error }, { status: owner.status });
  const db = createServiceClient();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  const { data, error } = await db.from("sites").select("id,org_id,url,platform,status,settings,created_at")
    .eq("org_id", owner.orgId).order("created_at", { ascending: false }).limit(100);
  if (error) return NextResponse.json({ error: "Unable to load sites" }, { status: 500 });
  return NextResponse.json({ sites: data ?? [] });
}

export async function POST(req: Request) {
  const owner = await requireOnboardingOrg();
  if ("error" in owner) return NextResponse.json({ error: owner.error }, { status: owner.status });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid site" }, { status: 400 });
  let url: string;
  try { url = normalizeSiteUrl(body.data.url); } catch { return NextResponse.json({ error: "Enter a valid public site URL" }, { status: 400 }); }
  const db = createServiceClient();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  const { data: priorOrg } = await db.from("orgs").select("id").eq("id", owner.orgId).maybeSingle();
  const { error: orgError } = await db.from("orgs").upsert({ id: owner.orgId, name: owner.orgId }, { onConflict: "id", ignoreDuplicates: true });
  if (orgError) return NextResponse.json({ error: "Unable to create organization record" }, { status: 500 });
  if (!priorOrg) await recordProductEvent(db, { orgId: owner.orgId, event: "signed_up", idempotencyKey: `signed-up:${owner.orgId}` });
  const { data: existing } = await db.from("sites").select("id,settings").eq("org_id", owner.orgId).eq("url", url).maybeSingle();
  const settings = existing?.settings && typeof existing.settings === "object" ? existing.settings as Record<string, unknown> : {};
  const previous = settings.onboarding && typeof settings.onboarding === "object" ? settings.onboarding as Record<string, unknown> : {};
  const auditUrl = body.data.auditUrl && new URL(body.data.auditUrl).host.toLowerCase() === new URL(url).host.toLowerCase() ? body.data.auditUrl : undefined;
  const onboarding = { step: "connect", autonomy: "auto_low", protectedPaths: [], dryRun: true, ...previous, ...(auditUrl ? { auditUrl } : {}) };
  const { data: saved, error } = await db.rpc("create_org_site_with_limit", {
    p_org_id: owner.orgId,
    p_url: url,
    p_platform: body.data.platform,
    p_settings: { ...settings, onboarding },
  });
  if (error) {
    if (error.message.includes("site limit reached")) {
      return NextResponse.json({ error: "Your current plan's site limit has been reached. Upgrade to add another site." }, { status: 409 });
    }
    return NextResponse.json({ error: "Unable to save site" }, { status: 500 });
  }
  const site = Array.isArray(saved) ? saved[0] : saved;
  if (!site) return NextResponse.json({ error: "Unable to save site" }, { status: 500 });
  return NextResponse.json({ site });
}
