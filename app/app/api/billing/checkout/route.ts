import { auth } from "@clerk/nextjs/server";
import { createDodoCheckout } from "@/lib/billing/dodo/checkout";
import { planById } from "@/lib/tools/billing/plans";

export async function POST(req: Request) {
  const { orgId, userId } = await auth();
  if (!orgId || !userId) return new Response("Unauthorized", { status: 401 });
  const body = (await req.json()) as { planId?: string };
  const planId = body.planId?.trim();
  if (!planId || !planById(planId)) return new Response("Unknown plan", { status: 400 });
  const origin = new URL(req.url).origin;
  const session = await createDodoCheckout({
    orgId,
    planId,
    returnUrl: `${origin}/billing?checkout=return`,
  });
  return Response.json(session);
}
