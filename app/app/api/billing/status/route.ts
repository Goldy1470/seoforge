import { auth } from "@clerk/nextjs/server";
import { createServiceClient } from "@/lib/db/client";
import { organizationSeatCount } from "@/lib/billing/seats";
import { loadBillingUsage } from "@/lib/billing/usage";
import { DEFAULT_PLANS } from "@/lib/tools/billing/plans";
import { checkAgentBilling } from "@/lib/tools/billing/check";

export async function GET() {
  const { orgId } = await auth();
  if (!orgId) return new Response("Unauthorized", { status: 401 });
  const db = createServiceClient();
  if (!db) return new Response("Billing data unavailable", { status: 503 });
  const [{ data: row, error }, seats] = await Promise.all([
    db.from("subscriptions").select("org_id,plan_id,status,external_id,customer_id,current_period_end,cancel_at_period_end")
      .eq("org_id", orgId).maybeSingle(),
    organizationSeatCount(orgId),
  ]);
  if (error) return new Response("Billing data unavailable", { status: 500 });
  const subscription = row ? {
    orgId: row.org_id as string,
    planId: row.plan_id as string,
    status: row.status as string,
    externalId: row.external_id as string | null,
    customerId: row.customer_id as string | null,
    currentPeriodEnd: row.current_period_end as string | null,
    cancelAtPeriodEnd: row.cancel_at_period_end as boolean,
  } : null;
  const usage = await loadBillingUsage(db, orgId, { seats });
  const gate = checkAgentBilling(subscription?.planId, subscription?.status, usage);
  if (subscription && !gate.allowWrites && gate.allowed) gate.reason = subscription.status === "trialing"
    ? "Your trial is report-only until a paid plan is active."
    : "Payment is past due. Reports continue, but site writes are paused.";
  return Response.json({ subscription, plans: DEFAULT_PLANS, usage, gate });
}
