import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { createMemoryCitationStore, runWeeklyCitationBatch } from "@/lib/citations";

const memory = createMemoryCitationStore();

export async function POST(req: Request) {
  const { orgId, userId } = await auth();
  if (!orgId || !userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json()) as { siteId?: string; ownHost?: string; planId?: string };
  const siteId = body.siteId ?? "site_demo";
  const ownHost = body.ownHost ?? "example.com";
  const planId = body.planId ?? "growth";
  const summary = await runWeeklyCitationBatch({
    orgId,
    siteId,
    ownHost,
    planId,
    checksThisMonth: 0,
    store: memory,
  });
  return NextResponse.json(summary);
}
