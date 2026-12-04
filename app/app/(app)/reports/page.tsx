import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { createServiceClient } from "@/lib/db/client";
import { createRepositories } from "@/lib/db/repos";

async function ReportList() {
  const session = await auth();
  if (!session.userId || !session.orgId) return <section className="sheet p-5">Choose an organization to view reports.</section>;
  const db = createServiceClient();
  if (!db) return <section className="sheet p-5"><h1 className="h-xl">Reports are unavailable</h1><p className="mt-3 text-sm text-mute">Rankra could not reach your report history. Refresh this page later.</p></section>;
  let reports;
  try { reports = await createRepositories(db).reports.list(session.orgId, { limit: 50 }); }
  catch { return <section className="sheet p-5"><h1 className="h-xl">Reports could not be loaded</h1><p className="mt-3 text-sm text-mute">Refresh the page later. Completed site runs and saved reports are retained.</p></section>; }
  const ordered = [...reports].sort((a, b) => b.created_at.localeCompare(a.created_at));
  return <div className="space-y-4">
    <div><p className="eyebrow">Your site history</p><h1 className="h-xl mt-2">Reports</h1><p className="lead mt-3">Weekly changes, completed measurements, approvals, and alerts.</p></div>
    {ordered.length ? ordered.map((row) => <article className="sheet p-5 sm:p-6" key={row.id}>
      <p className="eyebrow">{new Date(row.created_at).toLocaleString()}</p>
      <pre className="mt-4 whitespace-pre-wrap break-words font-sans text-sm leading-6 text-ink-2">{typeof row.payload.text === "string" ? row.payload.text : typeof row.payload.report === "string" ? row.payload.report : "Report content is unavailable."}</pre>
    </article>) : <section className="sheet p-6"><h2 className="h-lg">Your first report is on its way</h2><p className="mt-3 text-sm text-mute">Weekly reports appear here after a site run.</p></section>}
  </div>;
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<div className="sheet p-5">Loading reports…</div>}><ReportList /></Suspense>
  );
}
