import Link from "next/link";
import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { getOwnerDashboard } from "@/lib/owner-data";
import { createServiceClient } from "@/lib/db/client";

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 text-sm text-mute">{children}</p>;
}

async function DashboardData() {
  const session = await auth();
  if (!session.userId || !session.orgId) return <section className="sheet p-5">Choose an organization to view its site activity.</section>;
  const db = createServiceClient();
  if (!db) return <section className="sheet p-5"><h1 className="h-xl">Your dashboard is unavailable</h1><p className="mt-3 text-sm text-mute">Rankra could not reach your site data. Refresh this page later.</p></section>;
  let data;
  try { data = await getOwnerDashboard(session.orgId, db); }
  catch { return <section className="sheet p-5"><h1 className="h-xl">Your dashboard could not be loaded</h1><p className="mt-3 text-sm text-mute">Refresh this page later. Your saved site and change data remain intact.</p></section>; }
  const cards = [
    { label: "Site health", value: data.healthScore === null ? "—" : `${Math.round(data.healthScore)} / 100`, hint: data.latestRunAt ? `Last checked ${new Date(data.latestRunAt).toLocaleDateString()}` : "Run your first site check" },
    { label: "Applied this week", value: String(data.appliedThisWeek), hint: `${data.waitingThisWeek} waiting for your review` },
    { label: "Preview changes", value: String(data.previewsThisWeek), hint: "Dry-run changes do not touch your site" },
  ];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="eyebrow">Your workspace</p><h1 className="h-xl mt-2">Dashboard</h1></div>
        <Link className="btn btn-ink" href="/onboarding">Connect a site <span aria-hidden="true">→</span></Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map((card) => <section key={card.label} className="sheet p-5">
          <p className="eyebrow">{card.label}</p><p className="mt-2 text-3xl font-medium tracking-tight">{card.value}</p><p className="mt-2 text-sm text-mute">{card.hint}</p>
        </section>)}
      </div>
      {data.previewsThisWeek > 0 ? <section className="sheet flex flex-wrap items-center justify-between gap-3 p-5"><div><h2 className="font-semibold">Your preview is ready</h2><p className="mt-1 text-sm text-mute">Review each suggested change before deciding what to apply.</p></div><Link className="btn btn-ink" href="/preview">See proposed changes →</Link></section> : null}
      {data.maturedOutcomes.length ? <section className="sheet p-5 sm:p-6"><h2 className="h-lg">After your changes</h2><p className="mt-1 text-sm text-mute">Search clicks and selected GA4 key events for the same landing page before and after each mature change. Movement is not proof Rankra caused it.</p><ul className="mt-4 space-y-3">{data.maturedOutcomes.map((line) => <li key={line} className="border-t border-line pt-3 text-sm text-ink-2">{line}</li>)}</ul></section> : null}
      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <section className="sheet p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="h-lg">Recent changes</h2><Link className="link text-sm" href="/changes">View history</Link></div>
          {data.recentChanges.length ? <ul className="mt-5 divide-y divide-line">
            {data.recentChanges.slice(0, 5).map((change) => <li key={change.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0"><p className="font-medium">{change.field.replaceAll("_", " ")}</p><p className="mt-1 break-all text-xs text-mute">{change.target_url}</p></div>
              <span className="tag tag-plain">{change.status}</span>
            </li>)}
          </ul> : <Empty>{data.siteCount ? "Your next weekly check will add changes here." : "Connect a site to see proposed improvements and undo history."}</Empty>}
        </section>
        <div className="space-y-4">
          <section className="sheet p-5">
            <div className="flex items-center justify-between gap-3"><h2 className="h-lg">Needs your review</h2><span className="tag tag-ask">{data.pendingApprovals} waiting</span></div>
            {data.pendingApprovals ? <p className="mt-3 text-sm text-ink-2">Review the suggested changes before they go live.</p> : <Empty>Nothing is waiting for approval.</Empty>}
            <Link className="link mt-4 inline-block text-sm" href="/approvals">Open approvals</Link>
          </section>
          <section className="sheet p-5"><h2 className="h-lg">Latest report</h2>
            {data.latestReport ? <p className="mt-3 whitespace-pre-wrap text-sm text-ink-2">{data.latestReport}</p> : <Empty>Your first report will appear after a site check completes.</Empty>}
            <Link className="link mt-4 inline-block text-sm" href="/reports">All reports</Link>
          </section>
        </div>
      </div>
      <section className="sheet p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="h-lg">Alerts</h2><Link className="link text-sm" href="/alerts">All alerts</Link></div>
        {data.alerts.length ? <ul className="mt-4 space-y-3">{data.alerts.map((alert) => <li key={alert.id} className="flex flex-wrap justify-between gap-2 text-sm"><span>{alert.message}</span><span className="tag tag-plain">{alert.severity}</span></li>)}</ul> : <Empty>No site alerts right now.</Empty>}
      </section>
    </div>
  );
}

export default function DashboardPage() {
  return <Suspense fallback={<div className="sheet p-5">Loading your workspace…</div>}><DashboardData /></Suspense>;
}
