import { createServiceClient } from "@/lib/db/client";
import { verifyDodoWebhook } from "@/lib/billing/dodo/verify";
import { dodoEventSchema } from "@/lib/billing/dodo/events";
import { applyDodoWebhookEvent } from "@/lib/billing/sync";
import { createMemorySubscriptionStore } from "@/lib/billing/subscriptions";

const memory = createMemorySubscriptionStore();

export async function POST(req: Request) {
  const raw = await req.text();
  const secret = process.env.DODO_PAYMENTS_WEBHOOK_KEY;
  if (!secret) return new Response("Webhook not configured", { status: 503 });

  const verified = verifyDodoWebhook(
    raw,
    {
      webhookId: req.headers.get("webhook-id") ?? "",
      webhookTimestamp: req.headers.get("webhook-timestamp") ?? "",
      webhookSignature: req.headers.get("webhook-signature") ?? "",
    },
    secret,
  );
  if (!verified.ok) return new Response("Unauthorized", { status: 401 });

  const parsed = dodoEventSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) return new Response("Bad payload", { status: 400 });

  const event = parsed.data;
  let store = memory;
  const supa = createServiceClient();
  if (supa) {
    store = {
      async get(orgId) {
        const { data } = await supa.from("subscriptions").select("*").eq("org_id", orgId).maybeSingle();
        if (!data) return null;
        return {
          orgId: data.org_id as string,
          planId: data.plan_id as string,
          status: data.status as string,
          externalId: data.external_id as string | null,
          currentPeriodEnd: data.current_period_end as string | null,
        };
      },
      async upsert(row) {
        const { error } = await supa.from("subscriptions").upsert(
          {
            org_id: row.orgId,
            plan_id: row.planId,
            status: row.status,
            external_id: row.externalId,
            current_period_end: row.currentPeriodEnd,
          },
          { onConflict: "org_id" },
        );
        if (error) throw error;
        return row;
      },
    };
  }

  await applyDodoWebhookEvent(store, event);
  return new Response("ok");
}
