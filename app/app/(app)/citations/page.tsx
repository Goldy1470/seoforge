import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { CitationWorkspace } from "@/components/citation-workspace";
import { getOwnerSites } from "@/lib/owner-data";
import { createServiceClient } from "@/lib/db/client";
import { CITATION_ANSWER_LABEL } from "@/lib/citations/anthropic-answer";

export const instant = false;

export default async function CitationsPage() {
  const { userId, orgId } = await auth();
  if (!userId || !orgId) return <section className="sheet p-5"><h1 className="h-xl">AI citations</h1><p className="mt-3 text-sm text-mute">Sign in and choose an organization to see how AI answers cite your site.</p></section>;
  const db = createServiceClient();
  if (!db) return <section className="sheet p-5"><h1 className="h-xl">AI citation checks are unavailable</h1><p className="mt-3 text-sm text-mute">Rankra could not reach your saved checks. Refresh this page later or contact support if this continues.</p></section>;
  let sites;
  try { sites = await getOwnerSites(orgId, db); }
  catch { return <section className="sheet p-5"><h1 className="h-xl">Your sites could not be loaded</h1><p className="mt-3 text-sm text-mute">Refresh the page later. Your existing citation results are still saved.</p></section>; }
  return <div className="space-y-5"><header><h1 className="h-xl">AI citations</h1><p className="mt-2 text-sm text-mute">Check whether AI Overviews and web-enabled API answers cite your site for customer buying questions.</p>
    <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{CITATION_ANSWER_LABEL}</p></header>
    {sites.length ? <CitationWorkspace sites={sites.map((site) => ({ id: site.id, url: site.url }))} />
      : <section className="sheet p-6"><h2 className="h-lg">Connect a site to start</h2><p className="mt-3 text-sm text-mute">Add a site and customer buying questions before running citation checks.</p><Link className="btn btn-ink mt-4 inline-block" href="/onboarding">Connect a site</Link></section>}
  </div>;
}
