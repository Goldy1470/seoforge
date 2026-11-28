import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/db/client";
import { getNotificationPreference } from "@/lib/email/preferences";
import { saveNotificationPreferences } from "./actions";

export const instant = false;
export default async function NotificationsPage() {
  const { orgId, userId } = await auth();
  if (!orgId || !userId) redirect("/sign-in");
  const db = createServiceClient();
  if (!db) return <section className="sheet mx-auto max-w-2xl p-5"><h1 className="text-2xl font-semibold">Notification settings are unavailable</h1><p className="mt-3 text-sm text-zinc-600">Rankra could not load your saved preferences, so you cannot safely change them right now. Refresh this page later.</p></section>;
  let prefs;
  try { prefs = await getNotificationPreference(db, orgId, userId); }
  catch { return <section className="sheet mx-auto max-w-2xl p-5"><h1 className="text-2xl font-semibold">Notification settings could not be loaded</h1><p className="mt-3 text-sm text-zinc-600">Refresh the page later. Your current preferences remain in effect.</p></section>; }
  return <div className="mx-auto max-w-2xl space-y-5"><header><h1 className="text-2xl font-semibold">Notification preferences</h1><p className="mt-1 text-sm text-zinc-600">These choices apply to your account in the selected organization.</p></header>
    <form action={saveNotificationPreferences} className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5">
      <label className="flex items-start gap-3"><input name="weeklyReport" type="checkbox" defaultChecked={prefs.weekly_report_enabled} className="mt-1"/><span><strong>Weekly report emails</strong><span className="block text-sm text-zinc-600">A summary of changes, measurements, and open work.</span></span></label>
      <label className="flex items-start gap-3"><input name="approvalEmail" type="checkbox" defaultChecked={prefs.approval_email_enabled} className="mt-1"/><span><strong>Approval emails</strong><span className="block text-sm text-zinc-600">One email per run listing new drafts that need your decision.</span></span></label>
      <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900"><strong>Critical site alerts are always on.</strong> These warn you about outages or indexing blocks that can make your pages unavailable to search engines. You can still pause the site in settings.</div>
      <button className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white">Save preferences</button>
    </form></div>;
}
