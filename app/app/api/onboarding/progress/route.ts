import { NextResponse } from "next/server";
import { z } from "zod";
import { createServiceClient } from "@/lib/db/client";
import { requireOnboardingOrg } from "@/lib/onboarding/auth";

const Body = z.object({ siteId: z.string().uuid(), step: z.enum(["connect", "google", "guardrails", "baseline", "complete"]) });
export async function POST(req: Request) {
  const owner = await requireOnboardingOrg();
  if ("error" in owner) return NextResponse.json({ error: owner.error }, { status: owner.status });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid onboarding progress" }, { status: 400 });
  const db = createServiceClient();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  const { data: site } = await db.from("sites").select("settings").eq("id", body.data.siteId).eq("org_id", owner.orgId).maybeSingle();
  if (!site) return NextResponse.json({ error: "Site not found" }, { status: 404 });
  const settings = site.settings && typeof site.settings === "object" ? site.settings as Record<string, unknown> : {};
  const old = settings.onboarding && typeof settings.onboarding === "object" ? settings.onboarding as Record<string, unknown> : {};
  const { error } = await db.from("sites").update({ settings: { ...settings, onboarding: { ...old, step: body.data.step } } })
    .eq("id", body.data.siteId).eq("org_id", owner.orgId);
  if (error) return NextResponse.json({ error: "Could not save onboarding progress" }, { status: 500 });
  return NextResponse.json({ saved: true });
}