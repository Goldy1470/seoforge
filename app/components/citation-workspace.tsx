"use client";

import { useState } from "react";

type CitationSite = { id: string; url: string };
type PlatformSummary = { checks: number; cited: number; weakQueries: string[] };
type CitationResults = {
  weekly?: { weekKey: string; byPlatform: { google_aio: PlatformSummary; api_answer: PlatformSummary } };
  opportunities?: Array<{ title: string; query: string; reason: string; platform: string }>;
  records?: Array<{ id: string; query: string; platform: string; createdAt: string; result: { ownDomainCount: number; citedUrls: string[] } }>;
};

export function CitationWorkspace({ sites }: { sites: CitationSite[] }) {
  const [siteId, setSiteId] = useState(sites[0]?.id ?? "");
  const [results, setResults] = useState<CitationResults | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function loadResults() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/citations/status?siteId=${encodeURIComponent(siteId)}`);
      const body = await response.json() as CitationResults & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Citation results could not be loaded.");
      setResults(body);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Citation results could not be loaded. Refresh and try again."); }
    finally { setBusy(false); }
  }

  async function runChecks() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/citations/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ siteId }) });
      const body = await response.json() as { error?: string; blocked?: string; queriesChecked?: number };
      if (!response.ok) throw new Error(body.error ?? body.blocked ?? "Citation checks could not run.");
      setMessage(body.blocked ?? `Checks finished. ${body.queriesChecked ?? 0} buying questions were checked.`);
      const status = await fetch(`/api/citations/status?siteId=${encodeURIComponent(siteId)}`);
      if (status.ok) setResults(await status.json() as CitationResults);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Citation checks could not run. Check your plan and connected data, then try again."); }
    finally { setBusy(false); }
  }

  const platforms = results?.weekly?.byPlatform;
  return <div className="space-y-5">
    <section className="sheet flex flex-wrap items-end gap-3 p-5">
      <div className="min-w-0 flex-1"><label className="eyebrow" htmlFor="citation-site">Site</label><select id="citation-site" className="field mt-2" value={siteId} onChange={(event) => { setSiteId(event.target.value); setResults(null); setMessage(""); }}>
        {sites.map((site) => <option key={site.id} value={site.id}>{site.url}</option>)}
      </select></div>
      <button type="button" className="btn btn-plain" onClick={loadResults} disabled={busy}>{busy ? "Working…" : "Load results"}</button>
      <button type="button" className="btn btn-ink" onClick={runChecks} disabled={busy}>{busy ? "Working…" : "Run citation checks"}</button>
    </section>
    {message ? <p className="rounded-lg border border-line bg-white p-4 text-sm" role="status">{message}</p> : null}
    {results ? <>
      <section className="grid gap-3 sm:grid-cols-2">
        {(["google_aio", "api_answer"] as const).map((platform) => {
          const value = platforms?.[platform];
          return <article key={platform} className="sheet p-5"><p className="eyebrow">{platform === "google_aio" ? "Google AI Overviews" : "AI answer via API with web search"}</p>
            {value?.checks ? <p className="mt-2 text-sm">Your site appeared in {value.cited} of {value.checks} recent checks.</p> : <p className="mt-2 text-sm text-mute">No checks recorded yet. Run a check to see whether your site appears.</p>}
          </article>;
        })}
      </section>
      {results.opportunities?.length ? <section className="sheet p-5"><h2 className="h-lg">Questions where your site was not cited</h2><ul className="mt-3 space-y-3">{results.opportunities.map((item, index) => <li key={`${item.platform}:${item.query}:${index}`} className="border-t border-line pt-3"><p className="font-medium">{item.query}</p><p className="mt-1 text-sm text-mute">{item.reason}</p></li>)}</ul></section> : null}
      {results.records?.length ? <section className="sheet p-5"><h2 className="h-lg">Recent answers and sources</h2><ul className="mt-3 space-y-3">{results.records.slice(0, 10).map((record) => <li key={record.id} className="border-t border-line pt-3"><p className="font-medium">{record.query}</p><p className="mt-1 text-xs text-mute">{record.platform === "api_answer" ? "AI answer via API with web search" : "Google AI Overviews"} · {new Date(record.createdAt).toLocaleString()}</p><p className="mt-1 text-sm">Your site was cited {record.result.ownDomainCount} times.</p>{record.result.citedUrls.length ? <ul className="mt-2 space-y-1 text-xs">{record.result.citedUrls.slice(0, 5).map((url) => <li key={url} className="break-all">{url}</li>)}</ul> : null}</li>)}</ul></section> : null}
    </> : <section className="sheet p-5"><h2 className="font-medium">Citation results</h2><p className="mt-2 text-sm text-mute">Load saved results or run checks for this site. AI answer checks count against your monthly plan limit.</p></section>}
  </div>;
}
