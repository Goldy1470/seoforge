import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { createServiceClient } from "@/lib/db/client";
import { createRepositories } from "@/lib/db/repos";

export const instant = false;

export default async function AlertsPage() {
  const { userId, orgId } = await auth();
  if (!userId || !orgId) return <section className="sheet p-5"><h1 className="h-xl">Alerts</h1><p className="mt-3 text-sm text-mute">Sign in and choose an organization to view site alerts.</p></section>;
  const db = createServiceClient();
  if (!db) return <section className="sheet p-5"><h1 className="h-xl">Alerts are unavailable</h1><p className="mt-3 text-sm text-mute">Rankra could not reach your alert history. Refresh this page later or contact support if this continues.</p></section>;
  let alerts;
  try { alerts = await createRepositories(db).alerts.list(orgId, { limit: 100 }); }
  catch { return <section className="sheet p-5"><h1 className="h-xl">Alerts could not be loaded</h1><p className="mt-3 text-sm text-mute">Refresh the page later. Your site monitoring can continue while this history is unavailable.</p></section>; }
  const ordered = [...alerts].sort((a, b) => b.created_at.localeCompare(a.created_at));
  return <div className="space-y-5"><header><h1 className="h-xl">Alerts</h1><p className="mt-2 text-sm text-mute">Site outages, indexing blocks, and other issues that need your attention.</p></header>
    {ordered.length ? <ul className="space-y-3">{ordered.map((alert) => <li key={alert.id} className="sheet flex flex-wrap items-start justify-between gap-3 p-5"><div><p className="font-medium">{alert.message}</p><p className="mt-1 text-xs text-mute">{new Date(alert.created_at).toLocaleString()}</p></div><span className="tag tag-plain">{alert.severity}</span></li>)}</ul>
      : <section className="sheet p-6"><h2 className="h-lg">No site alerts right now</h2><p className="mt-3 text-sm text-mute">Rankra will add an alert here if a scheduled check finds an outage, an unexpected noindex, or a page removed from search.</p><Link className="link mt-4 inline-block text-sm" href="/settings">Review site monitoring settings</Link></section>}
  </div>;
}
