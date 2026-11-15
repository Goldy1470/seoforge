import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { createMemoryCitationStore, aggregateWeekly, opportunitiesFromWeekly } from "@/lib/citations";

const memory = createMemoryCitationStore();

export async function GET(req: Request) {
  const { orgId } = await auth();
  if (!orgId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const siteId = new URL(req.url).searchParams.get("siteId") ?? "site_demo";
  const rows = await memory.listForSite(siteId);
  const weekly = aggregateWeekly(siteId, rows);
  return NextResponse.json({
    weekly,
    opportunities: opportunitiesFromWeekly(weekly),
    records: rows.slice(-10),
    label: "API answers may differ from consumer apps",
  });
}
