import { NextResponse } from "next/server";
import { requireOnboardingOrg } from "@/lib/onboarding/auth";
import { verifiedGa4ForSite } from "@/lib/onboarding/ga4-api";

export async function GET(req: Request) {
  const owner = await requireOnboardingOrg();
  if ("error" in owner) return NextResponse.json({ error: owner.error }, { status: owner.status });
  const params = new URL(req.url).searchParams;
  const propertyId = params.get("propertyId") ?? "";
  const siteId = params.get("siteId") ?? "";
  if (!/^\d{4,20}$/.test(propertyId)) return NextResponse.json({ error: "Choose a GA4 property first." }, { status: 400 });
  if (!/^[0-9a-f-]{36}$/i.test(siteId)) return NextResponse.json({ error: "Choose a connected site first." }, { status: 400 });
  try {
    const connection = await verifiedGa4ForSite(owner.orgId, siteId);
    if ("error" in connection) return NextResponse.json({ error: connection.error }, { status: connection.status });
    const properties = await connection.analytics.listProperties({ orgId: owner.orgId });
    if (!properties.some((property) => property.propertyId === propertyId)) return NextResponse.json({ error: "That property is not available to this connected Analytics account." }, { status: 403 });
    const events = await connection.analytics.listKeyEvents(propertyId, { orgId: owner.orgId });
    return NextResponse.json({ events });
  } catch {
    return NextResponse.json({ error: "Could not read events. Check the connected Google account and property access." }, { status: 502 });
  }
}
