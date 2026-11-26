import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/db/client";
import { createSupabaseCitationStore, runWeeklyCitationBatch } from "@/lib/citations";
import { planById } from "@/lib/tools/billing/plans";

export async function POST(req: Request) {
  const { orgId, userId } = await auth();
  if (!orgId || !userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null) as { siteId?: string } | null;
  const siteId = body?.siteId;
  if (!siteId) return NextResponse.json({ error: "siteId is required" }, { status: 400 });
  const db = createServiceClient();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  const [{ data: site, error: siteError }, { data: subscription, error: subscriptionError }] = await Promise.all([
    db.from("sites").select("id,url").eq("org_id", orgId).eq("id", siteId).maybeSingle(),
    db.from("subscriptions").select("plan_id,status").eq("org_id", orgId).maybeSingle(),
  ]);
  if (siteError || subscriptionError) return NextResponse.json({ error: "Unable to load billing context" }, { status: 500 });
  if (!site) return NextResponse.json({ error: "Site not found" }, { status: 404 });
  if (!subscription || !["active", "trialing"].includes(subscription.status)) {
    return NextResponse.json({ error: "An active plan is required for new AI answer checks" }, { status: 402 });
  }
  const planId = subscription.plan_id;
  const plan = planById(planId);
  if (!plan) return NextResponse.json({ error: "Unknown plan" }, { status: 403 });
  const since = new Date();
  since.setUTCDate(1); since.setUTCHours(0, 0, 0, 0);
  const { count, error: usageError } = await db.from("ai_citation_checks").select("id", { count: "exact", head: true })
    .eq("org_id", orgId).gte("created_at", since.toISOString());
  if (usageError) return NextResponse.json({ error: "Unable to load AI answer check usage" }, { status: 500 });
  const checksThisMonth = Math.ceil((count ?? 0) / 2);
  const cap = plan.limits.ai_citation_checks_per_month ?? 0;
  if (checksThisMonth >= cap) return NextResponse.json({ queriesChecked: 0, blocked: "Monthly AI answer check limit reached." }, { status: 429 });
  const ownHost = new URL(site.url).hostname;
  const summary = await runWeeklyCitationBatch({
    orgId,
    siteId,
    ownHost,
    planId,
    checksThisMonth,
    maxQueries: Math.min(3, cap - checksThisMonth),
    store: createSupabaseCitationStore(db, orgId),
  });
  return NextResponse.json(summary);
}
