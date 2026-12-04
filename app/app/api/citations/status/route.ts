import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/db/client";
import { aggregateWeekly, createSupabaseCitationStore, opportunitiesFromWeekly } from "@/lib/citations";

export async function GET(req: Request) {
  const { orgId } = await auth();
  if (!orgId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const siteId = new URL(req.url).searchParams.get("siteId");
  if (!siteId) return NextResponse.json({ error: "siteId is required" }, { status: 400 });
  const db = createServiceClient();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });

  const { data: site, error } = await db.from("sites").select("id").eq("org_id", orgId).eq("id", siteId).maybeSingle();
  if (error) return NextResponse.json({ error: "Unable to load site" }, { status: 500 });
  if (!site) return NextResponse.json({ error: "Site not found" }, { status: 404 });

  const rows = await createSupabaseCitationStore(db, orgId).listForSite(siteId, 200);
  const weekly = aggregateWeekly(siteId, rows);
  return NextResponse.json({
    weekly,
    opportunities: opportunitiesFromWeekly(weekly),
    records: rows.slice(0, 10),
    label: "API answers may differ from consumer apps",
  });
}
