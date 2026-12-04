import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { applyPreviewChangesAction } from "../actions";
import { createServiceClient } from "@/lib/db/client";
import { createRepositories } from "@/lib/db/repos";
import { PreviewSelectionCheckbox } from "@/components/preview-selection-checkbox";

export const instant = false;
export default async function PreviewPage({ searchParams }: { searchParams?: Promise<{ checkout?: string }> }) {
  const query = await searchParams;
  const { orgId, userId } = await auth();
  if (!orgId || !userId) return <section className="sheet p-5">Sign in and choose an organization to view your preview.</section>;
  const db = createServiceClient();
  if (!db) return <section className="sheet p-5"><h1 className="h-xl">Your preview is unavailable</h1><p className="mt-3 text-sm text-mute">Refresh the page later or contact support if this continues.</p></section>;
  const repos = createRepositories(db);
  const [changes, subscription] = await Promise.all([repos.changes.list(orgId, { limit: 500 }), db.from("subscriptions").select("status").eq("org_id", orgId).maybeSingle()]);
  const rows = changes.filter((change) => change.status === "preview" || change.status === "draft").sort((a, b) => b.created_at.localeCompare(a.created_at));
  const canApply = subscription.data?.status === "active";
  return <div className="mx-auto max-w-4xl space-y-6">
    <header><p className="eyebrow">Your first result</p><h1 className="h-xl mt-2">Here’s what Rankra would change</h1><p className="lead mt-3">Each item shows the current value, suggested value, and why it may help.</p></header>
    {query?.checkout === "return" ? <p className="rounded-lg border border-lime-700/20 bg-lime-50 p-4 text-sm text-zinc-800">You’ve returned from checkout. {canApply ? "Your plan is active. Review the saved previews and choose which safe changes to apply." : "Your plan activation is still processing. Refresh this page in a moment; Rankra will keep your saved previews here."}</p> : null}
    {rows.length ? <form action={applyPreviewChangesAction} className="space-y-4">{rows.map((row) => <article key={row.id} className="sheet space-y-3 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold">{row.field.replaceAll("_", " ")} · {row.target_url}</h2><p className="mt-1 text-sm text-mute">{row.reason ?? "This change addresses an observed SEO issue."}</p></div><span className="tag tag-plain">{row.risk_tier === "AUTO" ? "Can be applied automatically" : "Needs your approval"}</span></div>
      <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-lg bg-paper-deep p-3"><p className="eyebrow">Before</p><p className="mt-1 break-words text-sm">{String(row.before_value ?? "Empty")}</p></div><div className="rounded-lg bg-paper-deep p-3"><p className="eyebrow">Suggested</p><p className="mt-1 break-words text-sm">{String(row.after_value ?? "Empty")}</p></div></div>
      {row.risk_tier === "AUTO" && row.status === "preview" ? <PreviewSelectionCheckbox changeId={row.id} /> : <p className="text-xs text-mute">This draft remains in Approvals for your review.</p>}
    </article>)}
    <div className="flex flex-wrap items-center gap-3">{canApply ? <button className="btn btn-ink" type="submit">Apply the safe changes</button> : <Link className="btn btn-ink" href="/billing?continue=preview">Choose a paid plan to apply safe changes</Link>}<Link className="link text-sm" href="/approvals">Review drafts</Link></div>
    {!canApply ? <p className="text-sm text-mute">Your preview is ready. An active paid plan is required before Rankra can write to your site.</p> : <p className="text-sm text-mute">Before each write, Rankra checks that the live value still matches this preview.</p>}
    </form> : <section className="sheet p-6"><h2 className="h-lg">No preview changes yet</h2><p className="mt-3 text-sm text-mute">Connect a site, then start a check from your dashboard. Its saved recommendations will appear here.</p><Link className="btn btn-ink mt-4 inline-block" href="/dashboard">Go to dashboard</Link></section>}
  </div>;
}
