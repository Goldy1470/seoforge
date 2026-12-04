import { NextResponse } from "next/server";
import { requireOnboardingOrg } from "@/lib/onboarding/auth";
import { verifiedGa4ForSite } from "@/lib/onboarding/ga4-api";

export async function GET(req: Request) {
  const owner = await requireOnboardingOrg();
  if ("error" in owner) return NextResponse.json({ error: owner.error }, { status: owner.status });
  const siteId = new URL(req.url).searchParams.get("siteId") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(siteId)) return NextResponse.json({ error: "Choose a connected site first." }, { status: 400 });
  try {
    const connection = await verifiedGa4ForSite(owner.orgId, siteId);
    if ("error" in connection) return NextResponse.json({ error: connection.error }, { status: connection.status });
    const properties = await connection.analytics.listProperties({ orgId: owner.orgId });
    return NextResponse.json({ properties });
  } catch {
    return NextResponse.json({ error: "Could not list Analytics properties. Check the connected Google account." }, { status: 502 });
  }
}
