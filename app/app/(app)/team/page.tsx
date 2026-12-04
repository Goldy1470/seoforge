import Link from "next/link";
import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { TeamInviteForm } from "@/components/team-invite";
import { organizationSeatUsage } from "@/lib/billing/seats";
import { createServiceClient } from "@/lib/db/client";
import { planById } from "@/lib/tools/billing/plans";

async function TeamData() {
  const { orgId } = await auth();
  if (!orgId) return <section><h1 className="text-2xl font-semibold">Team</h1><p className="mt-2 text-zinc-600">Select an organization to manage its team.</p></section>;

  const db = createServiceClient();
  if (!db) return <section className="sheet p-5"><h1 className="text-2xl font-semibold">Team details are unavailable</h1><p className="mt-3 text-sm text-zinc-600">Rankra could not check your plan or seat usage. Refresh later; inviting teammates is disabled until the limit can be verified.</p></section>;
  let subscription;
  let seats;
  try {
    const [subscriptionResult, seatUsage] = await Promise.all([
      db.from("subscriptions").select("plan_id").eq("org_id", orgId).maybeSingle(),
      organizationSeatUsage(orgId),
    ]);
    if (subscriptionResult.error) throw new Error("subscription read failed");
    subscription = subscriptionResult.data;
    seats = seatUsage;
  } catch {
    return <section className="sheet p-5"><h1 className="text-2xl font-semibold">Team details could not be loaded</h1><p className="mt-3 text-sm text-zinc-600">Refresh this page later. Rankra will not invite anyone until it can verify your seat limit.</p></section>;
  }
  const plan = planById(subscription?.plan_id ?? "starter");
  const seatLimit = plan?.limits.seats ?? 0;
  const committedSeats = seats.members + seats.pendingInvitations;
  const atLimit = committedSeats >= seatLimit;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Team</h1>
        <p className="mt-2 text-zinc-600">Invite teammates to work in this organization.</p>
      </div>
      <section className="rounded-xl border border-zinc-200 bg-white p-5" aria-labelledby="seat-usage">
        <h2 id="seat-usage" className="font-medium">{plan?.name ?? "Current plan"} seats</h2>
        <p className="mt-2 text-sm text-zinc-600">{seats.members} members and {seats.pendingInvitations} pending invitations / {seatLimit} seats.</p>
        {atLimit ? <p className="mt-3 text-sm text-amber-800">Your seat limit is reached. <Link href="/billing" className="underline">Upgrade your plan</Link> to invite another teammate.</p> : null}
      </section>
      {!atLimit ? <section className="rounded-xl border border-zinc-200 bg-white p-5" aria-labelledby="invite-heading">
        <h2 id="invite-heading" className="mb-4 font-medium">Invite a teammate</h2>
        <TeamInviteForm />
      </section> : null}
    </div>
  );
}

export default function TeamPage() {
  return <Suspense fallback={<div className="sheet p-5">Loading your team…</div>}><TeamData /></Suspense>;
}
