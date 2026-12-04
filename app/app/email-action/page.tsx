import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { verifyEmailActionToken } from "@/lib/email/action-token";
import { executeEmailAction } from "./actions";

async function ActionForm({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const secret = process.env.EMAIL_ACTION_TOKEN_SECRET;
  const claims = secret ? verifyEmailActionToken(token, secret) : null;
  if (!claims) return <section className="sheet p-6"><h1 className="h-lg">Link expired</h1><p className="mt-3 text-sm text-mute">This link is invalid or has expired. Sign in to Rankra and review the change in Approvals.</p><a className="btn btn-ink mt-5" href="/approvals">Open approvals</a></section>;
  const session = await auth();
  if (!session.userId) {
    const returnTo = `/email-action?token=${encodeURIComponent(token)}`;
    return <section className="sheet max-w-xl p-6"><p className="eyebrow">Signed email action</p><h1 className="h-lg mt-2">Sign in to confirm</h1><p className="mt-3 text-sm text-mute">Only an organization owner or admin can confirm this {claims.action} action.</p><a className="btn btn-ink mt-5" href={`/sign-in?redirect_url=${encodeURIComponent(returnTo)}`}>Sign in and continue</a></section>;
  }
  return <section className="sheet max-w-xl p-6"><p className="eyebrow">Signed email action</p><h1 className="h-lg mt-2">{claims.action === "undo" ? "Undo this change?" : `${claims.action === "approve" ? "Approve" : "Reject"} this change?`}</h1><p className="mt-3 text-sm text-mute">Sign in as an organization owner or admin to confirm this action. The link is valid until {new Date(claims.exp * 1000).toLocaleString()}.</p><form action={executeEmailAction} className="mt-5"><input type="hidden" name="token" value={token} /><button type="submit" className="btn btn-ink">Continue as owner</button></form></section>;
}

export default async function EmailActionPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  return <Suspense fallback={<div className="sheet p-5">Checking link…</div>}><ActionForm searchParams={searchParams} /></Suspense>;
}
