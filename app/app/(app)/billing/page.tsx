import { DEFAULT_PLANS } from "@/lib/tools/billing/plans";
import { BillingCheckoutButtons } from "@/components/billing-plans";

export default function BillingPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Billing</h1>
        <p className="mt-2 text-zinc-600">Manage plan and usage. Checkout is powered by Dodo Payments.</p>
      </div>
      <section className="grid gap-4 md:grid-cols-2">
        {DEFAULT_PLANS.map((plan) => (
          <div key={plan.id} className="rounded-xl border border-zinc-200 bg-white p-4">
            <h2 className="font-medium">{plan.name}</h2>
            <ul className="mt-2 list-inside list-disc text-sm text-zinc-600">
              <li>{plan.limits.sites ?? "—"} sites</li>
              <li>{plan.limits.changes_per_week ?? "—"} changes / week</li>
              <li>{plan.limits.seats ?? "—"} seats</li>
            </ul>
          </div>
        ))}
      </section>
      <BillingCheckoutButtons plans={DEFAULT_PLANS.map((p) => p.id)} />
    </div>
  );
}
