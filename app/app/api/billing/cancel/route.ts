import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/db/client";
import { requireOnboardingOrg } from "@/lib/onboarding/auth";
import { scheduleDodoCancellation } from "@/lib/billing/dodo/checkout";

export async function POST() {
  const owner = await requireOnboardingOrg();
  if ("error" in owner) return NextResponse.json({ error: owner.error }, { status: owner.status });
  const db = createServiceClient();
  if (!db) return NextResponse.json({ error: "Billing data unavailable" }, { status: 503 });
  const { data: subscription, error } = await db.from("subscriptions")
    .select("external_id,status,cancel_at_period_end").eq("org_id", owner.orgId).maybeSingle();
  if (error) return NextResponse.json({ error: "Billing data unavailable" }, { status: 500 });
  if (!subscription?.external_id || !["active", "past_due"].includes(subscription.status)) {
    return NextResponse.json({ error: "There is no active paid subscription to cancel." }, { status: 409 });
  }
  if (subscription.cancel_at_period_end) return NextResponse.json({ scheduled: true });
  try {
    await scheduleDodoCancellation(subscription.external_id);
  } catch {
    return NextResponse.json({ error: "Dodo could not schedule cancellation. Try again later." }, { status: 502 });
  }
  const { error: updateError } = await db.from("subscriptions").update({ cancel_at_period_end: true })
    .eq("org_id", owner.orgId);
  if (updateError) return NextResponse.json({ error: "Cancellation was accepted but billing state could not be refreshed." }, { status: 500 });
  return NextResponse.json({ scheduled: true });
}
