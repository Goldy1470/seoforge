import Link from "next/link";
import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { getOwnerChanges } from "@/lib/owner-data";
import { createServiceClient } from "@/lib/db/client";
import { undoChangeAction } from "../actions";

function valueText(value: unknown): string {
  if (value === null || value === undefined) return "Not recorded";
  return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}

async function ChangeHistory() {
  const session = await auth();
  if (!session.userId || !session.orgId) return <section className="sheet p-5">Choose an organization to view its change history.</section>;
  const db = createServiceClient();
  if (!db) return <section className="sheet p-5"><h1 className="h-xl">Change history is unavailable</h1><p className="mt-3 text-sm text-mute">Rankra could not reach your saved changes. Refresh this page later.</p></section>;
  let changes;
  try { changes = await getOwnerChanges(session.orgId, db); }
  catch { return <section className="sheet p-5"><h1 className="h-xl">Change history could not be loaded</h1><p className="mt-3 text-sm text-mute">Refresh this page later. Your applied changes remain recorded.</p></section>; }
  return <div className="space-y-6">
    <div><p className="eyebrow">A record of site activity</p><h1 className="h-xl mt-2">Change history</h1><p className="lead mt-3">See what changed, when it happened, and undo an applied update.</p></div>
    {changes.length ? <div className="space-y-3">{changes.map((change) => <article key={change.id} className="sheet min-w-0 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h2 className="text-lg font-medium capitalize">{change.field.replaceAll("_", " ")}</h2><p className="mt-1 break-all text-sm text-mute"><Link className="link" href={change.target_url} target="_blank" rel="noreferrer">{change.target_url}</Link></p><p className="mt-2 text-xs text-mute">{new Date(change.created_at).toLocaleString()}</p></div><span className="tag tag-plain">{change.status}</span></div>
      <p className="mt-4 text-sm text-ink-2">{change.reason ?? "Site update"}</p>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="min-w-0 rounded-xl bg-rust-wash p-4"><p className="eyebrow">Before</p><pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-xs text-rust">{valueText(change.before_value)}</pre></div>
        <div className="min-w-0 rounded-xl bg-leaf-wash p-4"><p className="eyebrow">After</p><pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-xs text-leaf">{valueText(change.after_value)}</pre></div>
      </div>
      {change.status === "applied" ? <form action={undoChangeAction} className="mt-4"><input type="hidden" name="changeId" value={change.id} /><button type="submit" className="btn btn-line btn-sm">Undo this change</button></form> : null}
    </article>)}</div> : <section className="sheet p-6"><h2 className="h-lg">No changes yet</h2><p className="mt-3 text-sm text-mute">Connect a site and run a check to start building your history.</p></section>}
  </div>;
}

export default function ChangesPage() {
  return <Suspense fallback={<div className="sheet p-5">Loading change history…</div>}><ChangeHistory /></Suspense>;
}
