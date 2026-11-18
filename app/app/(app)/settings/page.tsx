import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { getOwnerSites } from "@/lib/owner-data";
import { runSiteNowAction, saveSiteSettingsAction } from "../actions";

function lines(value: unknown): string {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").join("\n") : "";
}

async function SettingsData() {
  const session = await auth();
  if (!session.userId || !session.orgId) return <section className="sheet p-5">Choose an organization to manage its site settings.</section>;
  const sites = await getOwnerSites(session.orgId);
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
