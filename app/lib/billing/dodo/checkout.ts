export type CheckoutRequest = {
  orgId: string;
  planId: string;
  customerEmail?: string;
  returnUrl: string;
};

export type CheckoutResult = { sessionId: string; checkoutUrl: string | null };

function productIdForPlan(planId: string): string | null {
  const envKey = `DODO_PRODUCT_${planId.toUpperCase()}`;
  return process.env[envKey] ?? null;
}

/** Offline / CI: fake session. Production: POST /checkouts when DODO_PAYMENTS_API_KEY is set. */
export async function createDodoCheckout(req: CheckoutRequest): Promise<CheckoutResult> {
  const productId = productIdForPlan(req.planId);
  const apiKey = process.env.DODO_PAYMENTS_API_KEY;
  if (!apiKey || !productId) {
    return {
      sessionId: `cks_fake_${req.planId}`,
      checkoutUrl: `${req.returnUrl}?session=cks_fake_${req.planId}&plan=${req.planId}`,
    };
  }
  const base = process.env.DODO_API_BASE_URL ?? "https://test.dodopayments.com";
  const res = await fetch(`${base}/checkouts`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      product_id: productId,
      return_url: req.returnUrl,
      metadata: { org_id: req.orgId, plan_id: req.planId },
      customer: req.customerEmail ? { email: req.customerEmail } : undefined,
    }),
  });
  if (!res.ok) {
    throw new Error(`dodo checkout failed: ${res.status}`);
  }
  const json = (await res.json()) as { session_id?: string; checkout_url?: string | null };
  return {
    sessionId: json.session_id ?? "cks_unknown",
    checkoutUrl: json.checkout_url ?? null,
  };
}

export async function scheduleDodoCancellation(
  subscriptionId: string,
  options: { apiKey?: string; baseUrl?: string; fetch?: typeof fetch } = {},
): Promise<void> {
  const apiKey = options.apiKey ?? process.env.DODO_PAYMENTS_API_KEY;
  if (!apiKey) throw new Error("Dodo Payments is not configured");
  const base = (options.baseUrl ?? process.env.DODO_API_BASE_URL ?? "https://test.dodopayments.com").replace(/\/$/, "");
  const fetcher = options.fetch ?? fetch;
  const response = await fetcher(`${base}/subscriptions/${encodeURIComponent(subscriptionId)}`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      cancel_at_next_billing_date: true,
      cancel_reason: "cancelled_by_customer",
      cancellation_comment: "Cancellation requested from Rankra billing settings.",
    }),
  });
  if (!response.ok) throw new Error(`dodo cancellation failed: ${response.status}`);
}
