import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { createServiceClient } from "@/lib/db/client";
import { organizationSeatCount } from "@/lib/billing/seats";
import { loadBillingUsage } from "@/lib/billing/usage";
import { DEFAULT_PLANS, planById } from "@/lib/tools/billing/plans";
import { BillingCheckoutButtons } from "@/components/billing-plans";
import { BillingCancelButton } from "@/components/billing-cancel-button";

const usageRows = [["Sites", "sites", "sites"], ["Pages fetched", "pagesFetched", "pages_fetched"], ["Changes this week", "changesThisWeek", "changes_per_week"],
  ["New drafts this month", "newDraftsThisMonth", "new_drafts_per_month"], ["AI answer checks this month", "aiCitationChecksThisMonth", "ai_citation_checks_per_month"], ["Team seats", "seats", "seats"]] as const;

async function BillingData({ searchParams }: { searchParams?: Promise<{ continue?: string; checkout?: string }> }) {
  const query = await searchParams;
  const continuePreview = query?.continue === "preview";
  const { orgId } = await auth();
  if (!orgId) return <section className="sheet p-5"><h1 className="text-2xl font-semibold">Choose an organization</h1><p className="mt-3 text-sm text-mute">Select an organization before viewing its plan or checkout options.</p></section>;
  const db = createServiceClient();
  if (!db) return <section className="sheet p-5"><h1 className="text-2xl font-semibold">Billing is unavailable</h1><p className="mt-3 text-sm text-mute">Rankra could not load plan details. Refresh later; checkout is disabled until the current plan can be checked.</p></section>;
  let subscription;
  let seats: number;
  let usage;
  try {
    const [subscriptionResult, seatCount] = await Promise.all([
      db.from("subscriptions").select("plan_id,status,current_period_end,cancel_at_period_end,external_id").eq("org_id", orgId).maybeSingle(),
      organizationSeatCount(orgId),
    ]);
    if (subscriptionResult.error) throw new Error("subscription read failed");
    subscription = subscriptionResult.data;
    seats = seatCount;
    usage = await loadBillingUsage(db, orgId, { seats });
  } catch {
    return <section className="sheet p-5"><h1 className="text-2xl font-semibold">Billing details could not be loaded</h1><p className="mt-3 text-sm text-mute">Refresh this page later. Rankra will not start a plan change until it can verify your current subscription.</p></section>;
  }
  const currentPlan = subscription ? planById(subscription.plan_id) : undefined;
  return <div className="space-y-8">
    <div><h1 className="text-2xl font-semibold">Billing</h1><p className="mt-2 text-zinc-600">Your plan controls site capacity, agent changes, and team size.</p></div>
    {continuePreview ? <p className="rounded-lg border border-lime-700/20 bg-lime-50 p-4 text-sm text-zinc-800">After checkout, Rankra will return you to your saved preview so you can continue applying those changes.</p> : null}
    <section className="rounded-xl border border-zinc-200 bg-white p-5" aria-labelledby="current-plan">
      <h2 id="current-plan" className="font-medium">Current plan</h2><p className="mt-2 text-lg">{currentPlan ? `${currentPlan.name} · $${currentPlan.priceUsd}/month` : "No paid plan"}</p>
      <p className="mt-1 text-sm text-zinc-600">Status: {subscription?.status ?? "trialing"}</p>
      {subscription?.current_period_end ? <p className="mt-1 text-sm text-zinc-600">Current period ends {new Date(subscription.current_period_end).toLocaleDateString()}.</p> : null}
      {subscription?.cancel_at_period_end ? <p className="mt-2 text-sm text-amber-800">Cancellation is scheduled for the end of this billing period.</p> : null}
      {subscription?.external_id && !subscription.cancel_at_period_end ? <div className="mt-4"><BillingCancelButton /></div> : null}
    </section>
    <section className="rounded-xl border border-zinc-200 bg-white p-5" aria-labelledby="usage-heading">
      <h2 id="usage-heading" className="font-medium">Usage this period</h2>
      {usage && currentPlan ? <dl className="mt-4 grid gap-3 sm:grid-cols-2">{usageRows.map(([label, usageKey, limitKey]) => {
        const used = usage[usageKey]; const limit = currentPlan.limits[limitKey];
        return <div key={usageKey} className="rounded-lg bg-zinc-50 p-3"><dt className="text-sm text-zinc-600">{label}</dt><dd className="mt-1 font-medium">{used}{limit === undefined ? "" : ` / ${limit}`}</dd></div>;
      })}</dl> : <p className="mt-3 text-sm text-zinc-600">Usage will appear after your organization and plan are connected.</p>}
    </section>
    <section className="space-y-4" aria-labelledby="plans-heading"><div><h2 id="plans-heading" className="text-xl font-semibold">Plans</h2><p className="mt-1 text-sm text-zinc-600">Plan changes start through Dodo Payments checkout.</p></div>
      <div className="grid gap-4 md:grid-cols-2">{DEFAULT_PLANS.map((plan) => <article key={plan.id} className="rounded-xl border border-zinc-200 bg-white p-4">
        <h3 className="font-medium">{plan.name} · ${plan.priceUsd}/month</h3><p className="mt-1 text-sm text-zinc-600">{plan.blurb}</p>
        <ul className="mt-3 list-inside list-disc text-sm text-zinc-600"><li>{plan.limits.sites} sites</li><li>{plan.limits.changes_per_week} changes each week</li><li>{plan.limits.new_drafts_per_month} new drafts each month</li><li>{plan.limits.seats} team seats</li></ul>
      </article>)}</div>
      <BillingCheckoutButtons plans={DEFAULT_PLANS.filter((plan) => plan.id !== currentPlan?.id).map((plan) => plan.id)} returnTo={continuePreview ? "/preview" : "/billing"} />
    </section>
  </div>;
}

export default function BillingPage({ searchParams }: { searchParams?: Promise<{ continue?: string; checkout?: string }> }) {
  return <Suspense fallback={<div className="sheet p-5">Loading billing…</div>}><BillingData searchParams={searchParams} /></Suspense>;
}
