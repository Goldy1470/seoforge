import { NextResponse } from "next/server";
import { z } from "zod";
import { businessProfileInputSchema, parseBusinessProfile } from "@/lib/business-profile";
import { createServiceClient } from "@/lib/db/client";
import { requireOnboardingOrg } from "@/lib/onboarding/auth";

const Body = z.object({
  siteId: z.string().uuid(),
  autonomy: z.enum(["approve_all", "auto_low", "auto_all_auto"]),
  protectedPaths: z.array(z.string().max(240)).max(100),
  dryRun: z.boolean(),
  businessProfile: businessProfileInputSchema.optional(),
});

export async function POST(req: Request) {
  const owner = await requireOnboardingOrg();
  if ("error" in owner) return NextResponse.json({ error: owner.error }, { status: owner.status });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid onboarding settings" }, { status: 400 });
  const db = createServiceClient();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  const { data: site } = await db.from("sites").select("url,settings").eq("id", body.data.siteId).eq("org_id", owner.orgId).maybeSingle();
  if (!site) return NextResponse.json({ error: "Site not found" }, { status: 404 });

  let businessProfile = null;
  if (body.data.businessProfile) {
    try {
      businessProfile = parseBusinessProfile(body.data.businessProfile, site.url);
    } catch (error) {
      const message = error instanceof z.ZodError ? error.issues[0]?.message : null;
      return NextResponse.json({ error: message ?? "Invalid business profile" }, { status: 400 });
    }
  }

  const settings = site.settings && typeof site.settings === "object" ? site.settings as Record<string, unknown> : {};
  const old = settings.onboarding && typeof settings.onboarding === "object" ? settings.onboarding as Record<string, unknown> : {};
  const onboarding = { ...old, step: businessProfile ? "baseline" : "business", autonomy: body.data.autonomy,
    protectedPaths: body.data.protectedPaths, dryRun: body.data.dryRun };
  const { error } = await db.from("sites").update({ settings: { ...settings, ...(businessProfile ?? {}), onboarding } })
    .eq("id", body.data.siteId).eq("org_id", owner.orgId);
  if (error) return NextResponse.json({ error: "Could not save onboarding settings" }, { status: 500 });
  return NextResponse.json({ saved: true });
}
