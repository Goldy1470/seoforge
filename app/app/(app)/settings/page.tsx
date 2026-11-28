import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { getOwnerSites } from "@/lib/owner-data";
import { createServiceClient } from "@/lib/db/client";
import { runSiteNowAction, saveSiteSettingsAction } from "../actions";
import { Ga4EventPicker } from "@/components/ga4-event-picker";

function lines(value: unknown): string {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").join("\n") : "";
}

async function SettingsData() {
  const session = await auth();
  if (!session.userId || !session.orgId) return <section className="sheet p-5">Choose an organization to manage its site settings.</section>;
  const db = createServiceClient();
  if (!db) return <section className="sheet p-5"><h1 className="h-lg">Settings are unavailable</h1><p className="mt-3 text-sm text-mute">Rankra could not load your site settings. Refresh this page later; saved guardrails remain in effect.</p></section>;
  let sites;
  try { sites = await getOwnerSites(session.orgId, db); }
  catch { return <section className="sheet p-5"><h1 className="h-lg">Your sites could not be loaded</h1><p className="mt-3 text-sm text-mute">Refresh this page later. Your current guardrails will keep applying.</p></section>; }
  const site = sites.find((item) => item.status === "active") ?? sites[0];
  if (!site) return <section className="sheet p-6"><h1 className="h-lg">Connect a site first</h1><p className="mt-3 text-sm text-mute">Site controls become available after onboarding.</p></section>;
  const settings = site.settings ?? {};
  const autonomy = String(settings.autonomy ?? "approve_all");
  const cap = typeof settings.weekly_change_cap === "number" ? settings.weekly_change_cap : 10;
  return <div className="space-y-6">
    <div><p className="eyebrow">Control how Rankra works</p><h1 className="h-xl mt-2">Site settings</h1><p className="mt-3 break-all text-sm text-mute">{site.url}</p></div>
    <form action={saveSiteSettingsAction} className="sheet max-w-3xl space-y-6 p-5 sm:p-7">
      <input type="hidden" name="siteId" value={site.id} />
      <div><label className="eyebrow" htmlFor="autonomy">Change approval</label><select id="autonomy" name="autonomy" defaultValue={autonomy} className="field mt-2">
        <option value="approve_all">Ask me before every change</option><option value="auto_low">Automatically apply low-risk changes</option><option value="auto_all_auto">Automatically apply approved low-risk types</option>
      </select><p className="mt-2 text-xs text-mute">High-impact changes still wait for your approval.</p></div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div><label className="eyebrow" htmlFor="protectedPaths">Protected pages</label><textarea id="protectedPaths" name="protectedPaths" rows={5} defaultValue={lines(settings.protected_paths ?? settings.protectedPaths)} placeholder="/account&#10;/checkout/*" className="field mt-2 min-h-32 resize-y" /><p className="mt-2 text-xs text-mute">One path per line. Rankra leaves these pages alone.</p></div>
        <div><label className="eyebrow" htmlFor="topicsToAvoid">Topics to avoid</label><textarea id="topicsToAvoid" name="topicsToAvoid" rows={5} defaultValue={lines(settings.topics_to_avoid ?? settings.topicsToAvoid)} placeholder="One topic per line" className="field mt-2 min-h-32 resize-y" /><p className="mt-2 text-xs text-mute">Suggestions related to these topics are filtered out.</p></div>
      </div>
      <div><label className="eyebrow" htmlFor="brandVoiceNotes">Brand voice notes</label><textarea id="brandVoiceNotes" name="brandVoiceNotes" rows={4} defaultValue={String(settings.brand_voice_notes ?? settings.brandVoiceNotes ?? "")} placeholder="How should your business sound?" className="field mt-2 min-h-28 resize-y" /></div>
      <section className="space-y-5 border-t border-line pt-5" aria-labelledby="business-profile-title">
        <div><p className="eyebrow">Help Rankra prioritize</p><h2 id="business-profile-title" className="h-lg mt-1">Your business</h2><p className="mt-2 text-sm text-mute">These details guide recommendations for this site. You can leave any field blank.</p></div>
        <div><label className="eyebrow" htmlFor="businessDescription">What does your business do?</label><textarea id="businessDescription" name="businessDescription" rows={3} maxLength={1200} defaultValue={String(settings.business_description ?? "")} placeholder="Describe your business, customers, and what makes your offer useful." className="field mt-2 min-h-24 resize-y" /></div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div><label className="eyebrow" htmlFor="services">Main services or products</label><textarea id="services" name="services" rows={4} defaultValue={lines(settings.services)} placeholder="One service or product per line" className="field mt-2 min-h-28 resize-y" /><p className="mt-2 text-xs text-mute">Up to 20 entries, one per line.</p></div>
          <div><label className="eyebrow" htmlFor="locations">Locations served</label><textarea id="locations" name="locations" rows={4} defaultValue={lines(settings.locations)} placeholder="One city, region, or service area per line" className="field mt-2 min-h-28 resize-y" /><p className="mt-2 text-xs text-mute">Up to 20 entries, one per line.</p></div>
        </div>
        <div><label className="eyebrow" htmlFor="importantPages">Most important pages</label><textarea id="importantPages" name="importantPages" rows={3} defaultValue={lines(settings.important_pages)} placeholder={site.url.replace(/\/$/, "") + "/services"} className="field mt-2 min-h-24 resize-y" /><p className="mt-2 text-xs text-mute">One full URL per line. URLs must belong to this site.</p></div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div><label className="eyebrow" htmlFor="competitors">Competitors</label><textarea id="competitors" name="competitors" rows={4} defaultValue={lines(settings.competitors)} placeholder="example-competitor.com" className="field mt-2 min-h-28 resize-y" /><p className="mt-2 text-xs text-mute">Domains only. Duplicate domains are rejected after normalization.</p></div>
          <div><label className="eyebrow" htmlFor="trackedQuestions">Questions customers ask</label><textarea id="trackedQuestions" name="trackedQuestions" rows={4} defaultValue={lines(settings.tracked_questions)} placeholder="One customer question per line" className="field mt-2 min-h-28 resize-y" /><p className="mt-2 text-xs text-mute">Up to 20 questions for citation tracking.</p></div>
        </div>
      </section>
      <section className="space-y-4 border-t border-line pt-5" aria-labelledby="ga4-title">
        <div><p className="eyebrow">Measure useful outcomes</p><h2 id="ga4-title" className="h-lg mt-1">Google Analytics 4</h2><p className="mt-2 text-sm text-mute">Connect GA4, load the properties available to that Google account, then choose up to three configured key events. Reports compare aligned periods and hide small samples.</p></div>
        <Ga4EventPicker siteId={site.id} propertyId={String(settings.ga4_property_id ?? "")} selected={lines(settings.ga4_key_events).split("\n").filter(Boolean)} />
      </section>
      <div><label className="eyebrow" htmlFor="weeklyChangeCap">Weekly change limit</label><input id="weeklyChangeCap" name="weeklyChangeCap" type="number" min={0} max={500} defaultValue={cap} className="field mt-2 max-w-40" /><p className="mt-2 text-xs text-mute">The plan limit is enforced when you save.</p></div>
      <div className="space-y-3 border-t border-line pt-5">
        <label className="flex items-start gap-3 text-sm"><input name="dryRun" type="checkbox" defaultChecked={settings.dry_run !== false} className="mt-1 size-4 accent-[var(--color-leaf)]" /><span><strong>Preview only</strong><span className="mt-1 block text-xs text-mute">Rankra records suggestions without changing your site.</span></span></label>
        <label className="flex items-start gap-3 text-sm"><input name="killSwitch" type="checkbox" defaultChecked={settings.kill_switch === true} className="mt-1 size-4 accent-[var(--color-rust)]" /><span><strong>Pause all site activity</strong><span className="mt-1 block text-xs text-mute">Stops scheduled changes and observation runs for this site.</span></span></label>
      </div>
      <button type="submit" className="btn btn-ink">Save settings</button>
    </form>
    <form action={runSiteNowAction} className="sheet max-w-3xl p-5 sm:p-7">
      <input type="hidden" name="siteId" value={site.id} />
      <h2 className="h-lg">Run now</h2><p className="mt-2 text-sm text-mute">Start an agent run for this site. Your saved preview, approval, and change limits still apply.</p>
      <button type="submit" className="btn btn-lime mt-4">Start site run</button>
    </form>
  </div>;
}

export default function SettingsPage() {
  return <Suspense fallback={<div className="sheet p-5">Loading settings…</div>}><SettingsData /></Suspense>;
}
