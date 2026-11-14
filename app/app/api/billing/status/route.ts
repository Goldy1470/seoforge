import { auth } from "@clerk/nextjs/server";
import { createMemorySubscriptionStore } from "@/lib/billing/subscriptions";
import { DEFAULT_PLANS } from "@/lib/tools/billing/plans";
import { gateAgentWork } from "@/lib/tools/billing/gate";
import { zeroUsage } from "@/lib/tools/billing/fake";

const memory = createMemorySubscriptionStore();

export async function GET() {
  const { orgId } = await auth();
  if (!orgId) return new Response("Unauthorized", { status: 401 });
  const sub = await memory.get(orgId);
  const usage = zeroUsage();
  const gate = gateAgentWork({ subscription: sub, usage });
  return Response.json({ subscription: sub, plans: DEFAULT_PLANS, usage, gate });
}
