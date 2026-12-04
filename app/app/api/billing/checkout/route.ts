import { auth } from "@clerk/nextjs/server";
import { createDodoCheckout } from "@/lib/billing/dodo/checkout";
import { planById } from "@/lib/tools/billing/plans";

export async function POST(req: Request) {
  const { orgId, userId } = await auth();
  if (!orgId || !userId) return new Response("Unauthorized", { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { planId?: string; returnTo?: string };
  const planId = body.planId?.trim();
  if (!planId || !planById(planId)) return new Response("Unknown plan", { status: 400 });
  const returnTo = body.returnTo === "/preview" ? "/preview" : "/billing";
  const origin = new URL(req.url).origin;
  const session = await createDodoCheckout({ orgId, planId, returnUrl: `${origin}${returnTo}?checkout=return` });
  return Response.json(session);
}
