import { clerkClient } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createServiceClient } from "@/lib/db/client";
import { organizationSeatUsage, canInviteWithinSeatLimit } from "@/lib/billing/seats";
import { planById } from "@/lib/tools/billing/plans";
import { requireOnboardingOrg } from "@/lib/onboarding/auth";

const Body = z.object({ emailAddress: z.string().email().max(320) });

export async function POST(req: Request) {
  const owner = await requireOnboardingOrg();
  if ("error" in owner) return NextResponse.json({ error: owner.error }, { status: owner.status });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
  const db = createServiceClient();
  if (!db) return NextResponse.json({ error: "Billing data unavailable" }, { status: 503 });
  const { data: subscription, error } = await db.from("subscriptions").select("plan_id").eq("org_id", owner.orgId).maybeSingle();
  if (error) return NextResponse.json({ error: "Billing data unavailable" }, { status: 500 });
  const plan = planById(subscription?.plan_id ?? "starter");
  if (!plan) return NextResponse.json({ error: "Unknown plan" }, { status: 403 });
  const seats = await organizationSeatUsage(owner.orgId);
  if (!canInviteWithinSeatLimit(seats.members, seats.pendingInvitations, plan.limits.seats ?? 0)) {
    return NextResponse.json({ error: "Your plan's seat limit has been reached. Upgrade before inviting another teammate." }, { status: 409 });
  }
  try {
    const clerk = await clerkClient();
    await clerk.organizations.createOrganizationInvitation({
      organizationId: owner.orgId,
      emailAddress: parsed.data.emailAddress,
      role: "org:member",
      inviterUserId: owner.userId,
      redirectUrl: "/team",
    });
  } catch {
    return NextResponse.json({ error: "Clerk could not create this invitation" }, { status: 502 });
  }
  return NextResponse.json({ invited: true }, { status: 201 });
}
