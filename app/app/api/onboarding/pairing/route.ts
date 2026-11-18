import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createServiceClient } from "@/lib/db/client";
import { requireOnboardingOrg } from "@/lib/onboarding/auth";
import { newPairingCode, normalizeSiteUrl, PAIRING_TTL_MS } from "@/lib/onboarding/pairing";

const Body = z.object({ siteId: z.string().uuid() });
export async function POST(req: Request) {
  const owner = await requireOnboardingOrg();
  if ("error" in owner) return NextResponse.json({ error: owner.error }, { status: owner.status });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid site" }, { status: 400 });
  const db = createServiceClient();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  const { data: site } = await db.from("sites").select("id,url,platform,settings").eq("id", body.data.siteId).eq("org_id", owner.orgId).maybeSingle();
  if (!site) return NextResponse.json({ error: "Site not found" }, { status: 404 });
  if (site.platform !== "wordpress") return NextResponse.json({ error: "Pairing is available for WordPress sites" }, { status: 409 });
  await db.from("site_pairing_codes").delete().or(`expires_at.lt.${new Date().toISOString()},consumed_at.not.is.null`);
  const code = newPairingCode();
  const expiresAt = new Date(Date.now() + PAIRING_TTL_MS).toISOString();
  const { error } = await db.from("site_pairing_codes").insert({ org_id: owner.orgId, site_id: site.id,
    code_hash: createHash("sha256").update(code).digest("hex"), expires_at: expiresAt });
  if (error) return NextResponse.json({ error: "Unable to create pairing code" }, { status: 500 });
  const settings = site.settings && typeof site.settings === "object" ? site.settings as Record<string, unknown> : {};
  const previous = settings.onboarding && typeof settings.onboarding === "object" ? settings.onboarding as Record<string, unknown> : {};
  const { error: updateError } = await db.from("sites").update({ settings: { ...settings, onboarding: { ...previous, step: "connect" } } })
    .eq("id", site.id).eq("org_id", owner.orgId);
  if (updateError) return NextResponse.json({ error: "Unable to save onboarding state" }, { status: 500 });
  return NextResponse.json({ code, expiresAt, siteUrl: normalizeSiteUrl(site.url), appUrl: process.env.NEXT_PUBLIC_APP_URL ?? new URL(req.url).origin });
}