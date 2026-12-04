"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { isVariant, type EventName } from "@/lib/experiments";
import type { OnboardingDraft } from "@/lib/onboarding/steps";
import { onboardingResumeStep } from "@/lib/onboarding/pairing";
import { onboardingBusinessStepNext, prefillBusinessProfile } from "@/lib/onboarding/business-profile";

type Site = { id: string; url: string; platform: string; status: string; settings?: Record<string, unknown> };
type BusinessDraft = { businessDescription: string; services: string; locations: string };
type Baseline = { summary: string; score: number | null; fixes: Array<{ key: string; label: string; status: string; recommendation: string; evidence: Record<string, unknown> }> };
const initialDraft: OnboardingDraft = { url: "", platform: null, autonomy: "auto_low", protectedPaths: "", dryRun: true };
const labels = ["Your site", "Connect platform", "Google Search Console", "Guardrails", "Your business", "First report"];
const descriptions = ["Add the public URL you want Rankra to look after.", "Connect WordPress or continue in report mode.", "Link the Google data Rankra uses to measure results.", "Choose what Rankra may change and which pages it must leave alone.", "Tell Rankra what your business offers. This step is optional.", "Run a read-only audit of your real home page."];

async function jsonRequest(url: string, body?: unknown) {
  const response = await fetch(url, body === undefined ? { cache: "no-store" } : {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const json = await response.json() as Record<string, unknown>;
  if (!response.ok) throw new Error(typeof json.error === "string" ? json.error : "Request failed");
  return json;
}

export function OnboardingWizard() {
  const search = useSearchParams();
  const handoffUrl = search.get("url") ?? "";
  const handoffVisitor = search.get("visitor") ?? "";
  const handoffVariant = search.get("v") ?? "";
  const gscReturn = search.get("gsc") === "connected";
  const ga4Return = search.get("ga4") === "connected";
  const isAuditHandoff = search.get("from") === "audit";
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<OnboardingDraft>({ ...initialDraft, url: handoffUrl });
  const [site, setSite] = useState<Site | null>(null);
  const [pairing, setPairing] = useState<{ code: string; expiresAt: string; appUrl: string } | null>(null);
  const [baseline, setBaseline] = useState<Baseline | null>(null);
  const [business, setBusiness] = useState<BusinessDraft>({ businessDescription: "", services: "", locations: "" });
  const prefilledSite = useRef<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const tracked = useRef(false);

  useEffect(() => {
    if (!isAuditHandoff || tracked.current || !isVariant("audit_paywall", handoffVariant) || !/^[\w-]{8,64}$/.test(handoffVisitor)) return;
    tracked.current = true;
    const key = `rankra_signup_completed_${handoffVisitor}`;
    try { if (sessionStorage.getItem(key)) return; } catch { /* continue without session storage */ }
    try { sessionStorage.setItem(key, "1"); } catch { /* continue without session storage */ }
    const payload = JSON.stringify({ experiment: "audit_paywall", variant: handoffVariant, event: "signup_completed" satisfies EventName,
      visitorId: handoffVisitor, meta: { source: "free_audit" } });
    void fetch("/api/exp", { method: "POST", headers: { "content-type": "application/json" }, body: payload, keepalive: true });
  }, [handoffVariant, handoffVisitor, isAuditHandoff]);

  useEffect(() => {
    let live = true;
    void jsonRequest("/api/onboarding/sites").then(async (data) => {
      if (!live) return;
      const sites = data.sites as Site[] | undefined;
      const existing = handoffUrl ? sites?.find((item) => new URL(item.url).host === new URL(handoffUrl).host) : sites?.[0];
      if (!existing) return;
      setSite(existing);
      setDraft((old) => {
        const onboarding = existing.settings?.onboarding as Record<string, unknown> | undefined;
        return { ...old, url: old.url || existing.url, platform: existing.platform as OnboardingDraft["platform"],
          autonomy: (onboarding?.autonomy as OnboardingDraft["autonomy"]) ?? old.autonomy,
          protectedPaths: Array.isArray(onboarding?.protectedPaths) ? (onboarding.protectedPaths as string[]).join("\n") : old.protectedPaths,
          dryRun: typeof onboarding?.dryRun === "boolean" ? onboarding.dryRun : old.dryRun };
      });
      const progress = (existing.settings?.onboarding as Record<string, unknown> | undefined)?.step;
      const resumeStep = onboardingResumeStep({ step: progress, siteStatus: existing.status });
      setStep(gscReturn || ga4Return ? 3 : resumeStep);
      if (gscReturn || ga4Return) {
        void saveProgress(existing.id, "guardrails");
        const provider = gscReturn ? "gsc" : "ga4";
        void jsonRequest("/api/onboarding/" + provider + "/verify", { siteId: existing.id })
          .then(() => setNotice(provider === "gsc" ? "Search Console is connected and verified." : "Google Analytics is connected and verified."))
          .catch((error) => setError(error instanceof Error ? error.message : "Google connection could not be verified."));
      }
      if (resumeStep === 5) {
        const saved = await jsonRequest(`/api/onboarding/baseline?siteId=${encodeURIComponent(existing.id)}`).catch(() => null);
        if (live && saved) setBaseline(saved as Baseline);
      }
    }).catch(() => {});
    return () => { live = false; };
  }, [handoffUrl, gscReturn, ga4Return]);

  async function saveProgress(siteId: string, value: "connect" | "google" | "guardrails" | "baseline" | "complete") {
    await jsonRequest("/api/onboarding/progress", { siteId, step: value });
  }

  async function advanceTo(next: number, value: "google" | "guardrails") {
    if (site) await saveProgress(site.id, value);
    setStep(next);
  }

  async function detect() {
    setLoading(true); setError(null); setNotice(null);
    try {
      const detected = await jsonRequest("/api/onboarding/detect", { url: draft.url }) as { platform: string };
      const saved = await jsonRequest("/api/onboarding/sites", { url: draft.url, platform: detected.platform, auditUrl: isAuditHandoff ? draft.url : undefined }) as { site: Site };
      setSite(saved.site);
      setDraft((old) => ({ ...old, url: saved.site.url, platform: detected.platform as OnboardingDraft["platform"] }));
      setStep(1);
      if (detected.platform === "wordpress") await createPairing(saved.site.id);
      else setNotice(`${detected.platform} uses report mode during onboarding. Rankra will show fixes and platform instructions without changing your site.`);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save this site"); }
    finally { setLoading(false); }
  }

  async function createPairing(siteId = site?.id) {
    if (!siteId) return;
    setError(null);
    try {
      const data = await jsonRequest("/api/onboarding/pairing", { siteId }) as { code: string; expiresAt: string; appUrl: string };
      setPairing(data);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not create a pairing code"); }
  }

  async function checkConnection() {
    if (!site) return;
    setLoading(true); setError(null);
    try {
      const data = await jsonRequest("/api/onboarding/sites") as { sites: Site[] };
      const updated = data.sites.find((candidate) => candidate.id === site.id);
      if (updated?.status === "active") { await saveProgress(site.id, "google"); setSite(updated); setStep(2); setNotice("WordPress is connected."); }
      else setNotice("Rankra has not received the connection yet. Finish Connect in WordPress, then check again.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not check the connection"); }
    finally { setLoading(false); }
  }

  async function connectGoogle() {
    if (!site) return;
    setLoading(true); setError(null);
    try {
      const data = await jsonRequest("/api/onboarding/gsc", {}) as { configured: boolean; url?: string; message?: string };
      if (data.url) window.location.assign(data.url);
      else { await saveProgress(site.id, "guardrails"); setNotice(data.message ?? "Continue without Search Console."); setStep(3); }
    } catch (e) { setError(e instanceof Error ? e.message : "Could not start Search Console connection"); }
    finally { setLoading(false); }
  }

  async function connectGa4() {
    setLoading(true); setError(null);
    try {
      const data = await jsonRequest("/api/onboarding/ga4", {}) as { configured: boolean; url?: string; message?: string };
      if (data.url) window.location.assign(data.url);
      else setNotice(data.message ?? "You can connect Analytics later from site settings.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not start Google Analytics connection"); }
    finally { setLoading(false); }
  }

  async function saveGuardrails() {
    if (!site) return;
    setLoading(true); setError(null);
    try {
      await jsonRequest("/api/onboarding/settings", { siteId: site.id, autonomy: draft.autonomy,
        protectedPaths: draft.protectedPaths.split("\n").map((path) => path.trim()).filter(Boolean), dryRun: draft.dryRun });
      setStep(4);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save guardrails"); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    if (step !== 4 || !site || prefilledSite.current === site.id) return;
    prefilledSite.current = site.id;
    if (typeof site.settings?.business_description === "string" && site.settings.business_description.trim()) return;
    let live = true;
    void jsonRequest("/api/onboarding/homepage", { siteId: site.id }).then((homepage) => {
      if (!live) return;
      const suggestion = prefillBusinessProfile(homepage as { title?: string; metaDesc?: string }, {
        business_description: business.businessDescription,
      });
      setBusiness((current) => ({
        ...current,
        businessDescription: current.businessDescription || suggestion.businessDescription,
      }));
    }).catch(() => {});
    return () => { live = false; };
  }, [business.businessDescription, site, step]);
  async function runBaseline() {
    if (!site) return;
    setLoading(true); setError(null);
    try {
      const data = await jsonRequest("/api/onboarding/baseline", { siteId: site.id }) as Baseline;
      setBaseline(data);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not run the baseline audit"); }
    finally { setLoading(false); }
  }

  async function saveBusinessProfile(skipForNow: boolean) {
    if (!site) return;
    setLoading(true); setError(null);
    try {
      const splitLines = (value: string) => value.split("\n").map((item) => item.trim()).filter(Boolean);
      const profileValid = true;
      const onboarding = site.settings?.onboarding as Record<string, unknown> | undefined;
      await jsonRequest("/api/onboarding/settings", {
        siteId: site.id,
        autonomy: draft.autonomy,
        protectedPaths: splitLines(draft.protectedPaths),
        dryRun: draft.dryRun,
        businessProfile: {
          business_description: business.businessDescription,
          services: splitLines(business.services),
          locations: splitLines(business.locations),
          important_pages: Array.isArray(site.settings?.important_pages) ? site.settings.important_pages : [],
          competitors: Array.isArray(site.settings?.competitors) ? site.settings.competitors : [],
          tracked_questions: Array.isArray(site.settings?.tracked_questions) ? site.settings.tracked_questions : [],
        },
      });
      void onboarding;
      setStep(onboardingBusinessStepNext({ skipForNow, profileValid }));
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save business details"); }
    finally { setLoading(false); }
  }
  const report = baseline;
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Step {step + 1} of {labels.length} — {labels[step]}</p>
      <p className="mt-2 text-sm text-zinc-600">{descriptions[step]}</p>
      {isAuditHandoff && <p className="mt-3 rounded-lg bg-lime-50 p-3 text-sm text-zinc-800">Your free audit is ready to continue here. Add the site to generate the full report with every finding and recommendation.</p>}
      {step === 0 && <div className="mt-4 space-y-3">
        <input className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm" placeholder="https://your-site.com" value={draft.url} onChange={(e) => setDraft({ ...draft, url: e.target.value })} />
        <button type="button" disabled={!draft.url || loading} onClick={detect} className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{loading ? "Saving site…" : "Detect and save site"}</button>
      </div>}
      {step === 1 && <div className="mt-4 space-y-3 text-sm">
        <p>Detected: <strong>{draft.platform}</strong> — {site?.url}</p>
        {draft.platform === "wordpress" ? <>
          <p><a className="underline" href="/rankra-connector.zip" download>Download the Rankra Connector plugin</a>, install and activate it, then open <strong>Settings → Rankra Connector</strong> in WordPress.</p>
          {pairing ? <div className="rounded-lg border bg-zinc-50 p-4"><p className="text-xs text-zinc-500">One-time code · expires {new Date(pairing.expiresAt).toLocaleTimeString()}</p><code className="my-2 block break-all text-xl font-semibold tracking-widest">{pairing.code}</code><p>In the plugin settings, set the Rankra app URL to <code>{pairing.appUrl}</code> and paste this code. It can be used once.</p></div> : <button type="button" className="rounded border px-3 py-2" onClick={() => createPairing()}>Create pairing code</button>}
          <button type="button" disabled={loading} className="rounded border px-3 py-2" onClick={checkConnection}>{loading ? "Checking…" : "I connected WordPress — check"}</button>
        </> : <>
          <p>Onboarding is in report mode for this platform. Rankra will show all findings and platform-specific steps without writing to the site.</p>
          <button type="button" className="rounded-lg bg-zinc-900 px-4 py-2 text-white" onClick={() => void advanceTo(2, "google")}>Continue in report mode</button>
        </>}
      </div>}
      {step === 2 && <div className="mt-4 space-y-3 text-sm text-zinc-600">
        <p>Connect Search Console so weekly reports can measure clicks, impressions, and ranking changes. Rankra links it to your organization account.</p>
        <button type="button" disabled={loading} className="rounded-lg bg-zinc-900 px-4 py-2 text-white disabled:opacity-50" onClick={connectGoogle}>{loading ? "Preparing…" : "Connect Google Search Console"}</button>
        <button type="button" disabled={loading} className="rounded-lg border px-4 py-2 disabled:opacity-50" onClick={connectGa4}>Connect Google Analytics 4 (optional)</button>
        <button type="button" className="ml-2 rounded-lg border px-4 py-2" onClick={() => void advanceTo(3, "guardrails")}>Continue without Google</button>
      </div>}
      {step === 3 && <div className="mt-4 space-y-3 text-sm">
        <label className="block">Autonomy<select className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2" value={draft.autonomy} onChange={(e) => setDraft({ ...draft, autonomy: e.target.value as OnboardingDraft["autonomy"] })}>
          <option value="approve_all">Approve everything</option><option value="auto_low">Auto low-risk only</option><option value="auto_all_auto">Auto all AUTO tier</option></select></label>
        <label className="block">Protected paths (one per line)<textarea className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2" rows={3} value={draft.protectedPaths} onChange={(e) => setDraft({ ...draft, protectedPaths: e.target.value })} /></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={draft.dryRun} onChange={(e) => setDraft({ ...draft, dryRun: e.target.checked })} />Dry-run (recommended; no site writes)</label>
        <button type="button" disabled={!site || loading} className="rounded-lg bg-zinc-900 px-4 py-2 text-white disabled:opacity-50" onClick={saveGuardrails}>{loading ? "Saving…" : "Save guardrails"}</button>
      </div>}
      {step === 4 && <div className="mt-4 space-y-3">
        <p className="text-sm text-zinc-600">A few details help Rankra choose work that matters to your business. You can edit these later in Settings.</p>
        <label className="block text-sm font-medium">What does your business do?
          <textarea rows={3} maxLength={1200} className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2" value={business.businessDescription} onChange={(event) => setBusiness({ ...business, businessDescription: event.target.value })} placeholder="Use the homepage description as a starting point, then make it your own." />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium">Main services or products
            <textarea rows={3} className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2" value={business.services} onChange={(event) => setBusiness({ ...business, services: event.target.value })} placeholder="One per line" />
          </label>
          <label className="block text-sm font-medium">Locations served
            <textarea rows={3} className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2" value={business.locations} onChange={(event) => setBusiness({ ...business, locations: event.target.value })} placeholder="One per line" />
          </label>
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="button" disabled={!site || loading} onClick={() => saveBusinessProfile(false)} className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{loading ? "Saving…" : "Save and continue"}</button>
          <button type="button" disabled={!site || loading} onClick={() => saveBusinessProfile(true)} className="rounded-lg border px-4 py-2 text-sm disabled:opacity-50">Skip for now</button>
        </div>
      </div>}
      {step === 5 && <div className="mt-4 space-y-3">
        {!report && <button type="button" disabled={!site || loading} onClick={runBaseline} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{loading ? "Auditing the real site…" : "Run dry-run baseline"}</button>}
        {report && <><div className="rounded-lg bg-lime-50 p-4"><p className="text-sm font-semibold">Here is what Rankra would change</p><pre className="mt-2 whitespace-pre-wrap text-xs">{report.summary}</pre><p className="mt-2 text-xs">Score: {report.score == null ? "n/a" : `${Math.round(report.score * 100)}%`} · {report.fixes.length} findings · dry-run, no site changes made</p></div>
          {report.fixes.length ? <ul className="space-y-2">{report.fixes.map((fix) => <li key={fix.key} className="rounded-lg border p-3"><p className="font-medium">{fix.label} <span className="text-xs uppercase text-amber-700">{fix.status}</span></p><p className="mt-1 text-sm text-zinc-600">{fix.recommendation}</p><pre className="mt-1 whitespace-pre-wrap text-xs text-zinc-500">{JSON.stringify(fix.evidence, null, 2)}</pre></li>)}</ul> : <p className="rounded border p-3 text-sm">No immediate fixes found on the home page.</p>}</>}
      </div>}
      {notice && <p className="mt-3 rounded-lg bg-zinc-50 p-3 text-sm text-zinc-700">{notice}</p>}
      {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    </div>
  );
}
