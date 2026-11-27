import { NextResponse } from "next/server";
import { requireOnboardingOrg } from "@/lib/onboarding/auth";
import { createComposioGa4 } from "@/lib/tools/google/composio";

export async function GET(req: Request) {
  const owner = await requireOnboardingOrg();
  if ("error" in owner) return NextResponse.json({ error: owner.error }, { status: owner.status });
  const propertyId = new URL(req.url).searchParams.get("propertyId") ?? "";
  if (!/^\d{4,20}$/.test(propertyId)) return NextResponse.json({ error: "Enter a valid GA4 property ID first." }, { status: 400 });
  const apiKey = process.env.COMPOSIO_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "Google Analytics is not connected yet." }, { status: 409 });
  const end = new Date(); end.setUTCDate(end.getUTCDate() - 1);
  const start = new Date(end); start.setUTCDate(start.getUTCDate() - 27);
  try {
    const rows = await createComposioGa4({ apiKey }).runReport({ propertyId, dateRanges: [{ startDate: start.toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10) }],
      dimensions: ["eventName"], metrics: ["eventCount"] }, { orgId: owner.orgId });
    const events = [...new Set(rows.map((row) => String(row.eventName ?? "")).filter((name) => /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(name)))].slice(0, 100);
    return NextResponse.json({ events });
  } catch {
    return NextResponse.json({ error: "Could not read events. Check the connected Google account and property access." }, { status: 502 });
  }
}
