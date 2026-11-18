import { NextResponse } from "next/server";
import { z } from "zod";
import { createServiceClient } from "@/lib/db/client";
import { requireOnboardingOrg } from "@/lib/onboarding/auth";

const Body = z.object({ siteId: z.string().uuid(), autonomy: z.enum(["approve_all", "auto_low", "auto_all_auto"]),
  protectedPaths: z.array(z.string().max(240)).max(100), dryRun: z.boolean() });
export async function POST(req: Request) {
  const owner = await requireOnboardingOrg();
  if ("error" in owner) return NextResponse.json({ error: owner.error }, { status: owner.status });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid guardrails" }, { status: 400 });
  const db = createServiceClient();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  const { data: site } = await db.from("sites").select("settings").eq("id", body.data.siteId).eq("org_id", owner.orgId).maybeSingle();
  if (!site) return NextResponse.json({ error: "Site not found" }, { status: 404 });
  const settings = site.settings && typeof site.settings === "object" ? site.settings as Record<string, unknown> : {};
  const old = settings.onboarding && typeof settings.onboarding === "object" ? settings.onboarding as Record<string, unknown> : {};
  const onboarding = { ...old, step: "baseline", autonomy: body.data.autonomy,
    protectedPaths: body.data.protectedPaths, dryRun: body.data.dryRun };
  const { error } = await db.from("sites").update({ settings: { ...settings, onboarding } }).eq("id", body.data.siteId).eq("org_id", owner.orgId);
  if (error) return NextResponse.json({ error: "Could not save guardrails" }, { status: 500 });
  return NextResponse.json({ saved: true });
}