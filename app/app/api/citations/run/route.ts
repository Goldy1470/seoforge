import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/db/client";
import { createSupabaseCitationStore, runWeeklyCitationBatch } from "@/lib/citations";
import { planById } from "@/lib/tools/billing/plans";
import { createComposioGsc } from "@/lib/tools/google/composio";
import { createTregDataProvider } from "@/lib/tools/data/treg-provider";
import { createAnthropicAnswerChecker } from "@/lib/citations/anthropic-answer";

const strings = (value: unknown, max: number): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v.trim().length > 0).slice(0, max) : [];

export async function POST(req: Request) {
  const { orgId, userId } = await auth();
  if (!orgId || !userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { siteId?: string } | null;
  const siteId = body?.siteId;
  if (!siteId) return NextResponse.json({ error: "siteId is required" }, { status: 400 });
  const db = createServiceClient();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });

  const [siteRes, subscriptionRes, gscRes] = await Promise.all([
    db.from("sites").select("id,url,settings").eq("org_id", orgId).eq("id", siteId).maybeSingle(),
    db.from("subscriptions").select("plan_id,status").eq("org_id", orgId).maybeSingle(),
    db.from("site_connections").select("id,connector_type,status").eq("org_id", orgId).eq("site_id", siteId),
  ]);
  if (siteRes.error || subscriptionRes.error) return NextResponse.json({ error: "Unable to load billing context" }, { status: 500 });
  const site = siteRes.data;
  const subscription = subscriptionRes.data;
  if (!site) return NextResponse.json({ error: "Site not found" }, { status: 404 });
  if (!subscription || !["active", "trialing"].includes(subscription.status)) {
    return NextResponse.json({ error: "An active plan is required for new AI answer checks" }, { status: 402 });
  }
  const plan = planById(subscription.plan_id);
  if (!plan) return NextResponse.json({ error: "Unknown plan" }, { status: 403 });

  const since = new Date();
  since.setUTCDate(1);
  since.setUTCHours(0, 0, 0, 0);
  const { count, error: usageError } = await db
    .from("ai_citation_checks")
    .select("id", { count: "exact", head: true })
    .eq("org_id", orgId)
    .gte("created_at", since.toISOString());
  if (usageError) return NextResponse.json({ error: "Unable to load AI answer check usage" }, { status: 500 });
  // One stored row = one check (one question on one source).
  const checksThisMonth = count ?? 0;
  const cap = plan.limits.ai_citation_checks_per_month ?? 0;
  if (checksThisMonth >= cap) return NextResponse.json({ queriesChecked: 0, blocked: "Monthly AI answer check limit reached." }, { status: 429 });

  const settings = (site.settings ?? {}) as Record<string, unknown>;
  const gscConnected = (gscRes.data ?? []).some(
    (row) => row.status === "active" && /^(gsc|google_search_console|composio_gsc)$/i.test(String(row.connector_type)),
  );
  const composioKey = process.env.COMPOSIO_API_KEY;
  const tregToken = process.env.TREG_TOKEN;
  const apiAnswer = process.env.ANTHROPIC_API_KEY ? createAnthropicAnswerChecker({
    onUsage: async (usage) => {
      const { error: usageError } = await db.from("llm_usage").insert({
        org_id: orgId, site_id: siteId, model: "claude-haiku-5-5", input_tokens: usage.inputTokens,
        output_tokens: usage.outputTokens, cost_micro: Math.max(0, usage.costMicro - usage.webSearchRequests * 10_000),
      });
      if (usageError) throw new Error("Could not record AI answer token usage");
      const { error: costError } = await db.from("provider_costs").insert({
        org_id: orgId, site_id: siteId, provider: "anthropic", operation: "web_search_citation_check",
        cost_micro: usage.webSearchRequests * 10_000, meta: { model: "claude-haiku-5-5", webSearchRequests: usage.webSearchRequests },
      });
      if (costError) throw new Error("Could not record AI answer provider cost");
    },
  }) : undefined;

  const summary = await runWeeklyCitationBatch({
    orgId,
    siteId,
    siteUrl: site.url,
    planId: plan.id,
    checksThisMonth,
    maxQueries: 5,
    store: createSupabaseCitationStore(db, orgId),
    deps: {
      ...(tregToken
        ? {
            data: createTregDataProvider({
              token: tregToken,
              onCost: async (record) => {
                await db.from("provider_costs").insert({
                  org_id: orgId,
                  site_id: siteId,
                  provider: "treg.to",
                  operation: record.endpointId,
                  cost_micro: record.costMicro,
                  meta: { source: "ai_citation_check" },
                });
              },
            }),
          }
        : {}),
      ...(gscConnected && composioKey ? { gsc: createComposioGsc({ apiKey: composioKey }) } : {}),
      ...(apiAnswer ? { apiAnswer } : {}),
      trackedQuestions: strings(settings.tracked_questions, 20),
      competitors: strings(settings.competitors, 10),
    },
  });
  return NextResponse.json(summary);
}
