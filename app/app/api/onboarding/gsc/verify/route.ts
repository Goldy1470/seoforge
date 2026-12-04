import { NextResponse } from "next/server";
import { z } from "zod";
import { requireOnboardingOrg } from "@/lib/onboarding/auth";
import { createServiceClient } from "@/lib/db/client";
import { findActiveComposioAccount, recordGoogleConnection } from "@/lib/onboarding/composio-connections";
const Body = z.object({ siteId: z.string().uuid() });
export async function POST(req: Request) {
  const owner = await requireOnboardingOrg();
  if ("error" in owner) return NextResponse.json({ error: owner.error }, { status: owner.status });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "A saved site is required." }, { status: 400 });
  const authConfigId = process.env.COMPOSIO_GSC_AUTH_CONFIG_ID;
  const apiKey = process.env.COMPOSIO_API_KEY;
  const db = createServiceClient();
  if (!authConfigId || !apiKey || !db) return NextResponse.json({ error: "Search Console connection verification is unavailable." }, { status: 503 });
  const { data: site, error } = await db.from("sites").select("id").eq("org_id", owner.orgId).eq("id", parsed.data.siteId).maybeSingle();
  if (error || !site) return NextResponse.json({ error: "Site not found." }, { status: 404 });
  try {
    const account = await findActiveComposioAccount({ apiKey, userId: owner.orgId, authConfigId });
    if (!account) return NextResponse.json({ error: "Search Console is not active yet. Finish Google's consent step, then try again." }, { status: 409 });
    await recordGoogleConnection({ db, orgId: owner.orgId, siteId: site.id, connectorType: "gsc", accountId: account.id });
    return NextResponse.json({ connected: true });
  } catch {
    return NextResponse.json({ error: "Could not verify Search Console. Try again shortly." }, { status: 502 });
  }
}
