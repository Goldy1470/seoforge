"use client";

import { useState } from "react";

export function BillingCheckoutButtons({ plans }: { plans: string[] }) {
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function checkout(planId: string) {
    setLoading(planId);
    setError(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      if (!res.ok) throw new Error("checkout failed");
      const json = (await res.json()) as { checkoutUrl: string | null };
      if (json.checkoutUrl) globalThis.location.assign(json.checkoutUrl);
    } catch {
      setError("Could not start checkout.");
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4">
      <h2 className="font-medium">Upgrade</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {plans.map((id) => (
          <button
            key={id}
            type="button"
            disabled={loading === id}
            onClick={() => checkout(id)}
            className="rounded-lg bg-zinc-900 px-3 py-2 text-sm text-white disabled:opacity-50"
          >
            {loading === id ? "..." : `Checkout ${id}`}
          </button>
        ))}
      </div>
      {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
    </div>
  );
}
