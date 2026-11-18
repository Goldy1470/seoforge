export type SchedulableSite = { id: string; org_id: string; status: string; settings: Record<string, unknown> };
export type SubscriptionStatus = { org_id: string; status: string };

export function isoWeekKey(date: Date): string {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(day.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((day.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${day.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function selectSchedulableSites<T extends SchedulableSite>(sites: T[], subscriptions: SubscriptionStatus[]): T[] {
  const subscribed = new Set(subscriptions.filter((row) => row.status === "active" || row.status === "trialing").map((row) => row.org_id));
  return sites.filter((site) => site.status === "active" && subscribed.has(site.org_id) && site.settings.kill_switch !== true);
}

export async function triggerWeeklySites<T extends SchedulableSite>(input: {
  sites: T[]; subscriptions: SubscriptionStatus[]; date: Date;
  trigger: (site: T, key: string) => Promise<unknown>;
}): Promise<{ triggered: number; skipped: number }> {
  const eligible = selectSchedulableSites(input.sites, input.subscriptions);
  const week = isoWeekKey(input.date);
  for (const site of eligible) await input.trigger(site, `${site.id}:${week}`);
  return { triggered: eligible.length, skipped: input.sites.length - eligible.length };
}

export function canRunNow(lastStartedAt: string | null, now = new Date(), cooldownMinutes = 15): boolean {
  if (!lastStartedAt) return true;
  const timestamp = Date.parse(lastStartedAt);
  return !Number.isFinite(timestamp) || now.getTime() - timestamp >= cooldownMinutes * 60_000;
}
