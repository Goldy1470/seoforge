import Link from "next/link";
import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { getApprovalInbox } from "@/lib/owner-data";
import { createServiceClient } from "@/lib/db/client";
import { approveChangeAction, editAndApproveChangeAction, rejectChangeAction } from "../actions";

function showValue(value: unknown): string {
  if (value === null || value === undefined) return "No value recorded";
  return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}

async function ApprovalsData() {
  const session = await auth();
  if (!session.userId || !session.orgId) return <section className="sheet p-5">Choose an organization to review site changes.</section>;
  const db = createServiceClient();
  if (!db) return <section className="sheet p-5"><h1 className="h-xl">Approvals are unavailable</h1><p className="mt-3 text-sm text-mute">Rankra could not load pending decisions. Refresh later; no approval decision has been changed.</p></section>;
  let items;
  try { items = await getApprovalInbox(session.orgId, db); }
  catch { return <section className="sheet p-5"><h1 className="h-xl">Approvals could not be loaded</h1><p className="mt-3 text-sm text-mute">Refresh this page later. Pending changes will remain paused until you review them.</p></section>; }
  return <div className="space-y-6">
    <div><p className="eyebrow">Owner review</p><h1 className="h-xl mt-2">Approvals</h1><p className="lead mt-3">Review each suggested change before it reaches your site.</p></div>
    {items.length ? <div className="space-y-4">{items.map(({ approval, change }) => change ? <section key={approval.id} className="sheet min-w-0 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h2 className="h-lg">{change.field.replaceAll("_", " ")}</h2><p className="mt-2 break-all text-sm text-mute"><Link className="link" href={change.target_url} target="_blank" rel="noreferrer">{change.target_url}</Link></p></div><span className="tag tag-ask">Needs review</span></div>
      <p className="mt-4 text-sm text-ink-2">{change.reason ?? "Rankra found a possible improvement for this page."}</p>
      <div className="mt-5 grid gap-3 md:grid-cols-2">
        <div className="min-w-0 rounded-xl bg-rust-wash p-4"><p className="eyebrow">Current</p><pre className="mt-2 whitespace-pre-wrap break-words font-mono text-sm text-rust">{showValue(change.before_value)}</pre></div>
        <div className="min-w-0 rounded-xl bg-leaf-wash p-4"><p className="eyebrow">Suggested</p><pre className="mt-2 whitespace-pre-wrap break-words font-mono text-sm text-leaf">{showValue(change.after_value)}</pre></div>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <form action={approveChangeAction}><input type="hidden" name="approvalId" value={approval.id} /><button className="btn btn-ink btn-sm" type="submit">Approve</button></form>
        <form action={rejectChangeAction}><input type="hidden" name="approvalId" value={approval.id} /><button className="btn btn-line btn-sm" type="submit">Reject</button></form>
      </div>
      {!change.platform_change_id && typeof change.after_value === "string" ? <form action={editAndApproveChangeAction} className="mt-5 border-t border-line pt-5">
        <input type="hidden" name="approvalId" value={approval.id} />
        <label className="eyebrow" htmlFor={`edit-${approval.id}`}>Edit, then approve</label>
        <textarea id={`edit-${approval.id}`} name="proposedValue" defaultValue={change.after_value} rows={3} className="field mt-2 min-h-24 resize-y" />
        <button className="btn btn-lime btn-sm mt-3" type="submit">Save and approve</button>
      </form> : null}
    </section> : <section key={approval.id} className="sheet p-5 text-sm text-mute">This approval no longer has a change attached.</section>)}</div> : <section className="sheet p-6"><h2 className="h-lg">You’re all caught up</h2><p className="mt-3 text-sm text-mute">New items will appear here when a change needs your review.</p></section>}
  </div>;
}

export default function ApprovalsPage() {
  return <Suspense fallback={<div className="sheet p-5">Loading approvals…</div>}><ApprovalsData /></Suspense>;
}
