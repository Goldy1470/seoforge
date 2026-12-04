export type SchedulableSite = { id: string; org_id: string; status: string; settings: Record<string, unknown> };
export type SubscriptionStatus = { org_id: string; status: string };
export const WEEKLY_FANOUT_CONCURRENCY = 10;

/**
 * Subscription states that still get the weekly run. past_due keeps reports
 * going with site writes paused (the worker's billing gate enforces that).
 */
export const REPORTING_SUBSCRIPTION_STATUSES = ["active", "trialing", "past_due"] as const;

export function isoWeekKey(date: Date): string {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(day.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((day.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${day.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function selectSchedulableSites<T extends SchedulableSite>(sites: T[], subscriptions: SubscriptionStatus[]): T[] {
  const reporting = new Set<string>(REPORTING_SUBSCRIPTION_STATUSES);
  const subscribed = new Set(subscriptions.filter((row) => reporting.has(row.status)).map((row) => row.org_id));
  return sites.filter((site) => site.status === "active" && subscribed.has(site.org_id) && site.settings.kill_switch !== true);
}

export async function triggerWeeklySites<T extends SchedulableSite>(input: {
  sites: T[]; subscriptions: SubscriptionStatus[]; date: Date;
  trigger: (site: T, key: string) => Promise<unknown>;
  concurrency?: number;
}): Promise<{ triggered: number; skipped: number }> {
  const eligible = selectSchedulableSites(input.sites, input.subscriptions);
  const week = isoWeekKey(input.date);
  const concurrency = Math.max(1, Math.floor(input.concurrency ?? WEEKLY_FANOUT_CONCURRENCY));
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, eligible.length) }, async () => {
    while (cursor < eligible.length) {
      const site = eligible[cursor++];
      if (site) await input.trigger(site, `${site.id}:${week}`);
    }
  }));
  return { triggered: eligible.length, skipped: input.sites.length - eligible.length };
}

export function canRunNow(lastStartedAt: string | null, now = new Date(), cooldownMinutes = 15): boolean {
  if (!lastStartedAt) return true;
  const timestamp = Date.parse(lastStartedAt);
  return !Number.isFinite(timestamp) || now.getTime() - timestamp >= cooldownMinutes * 60_000;
}
