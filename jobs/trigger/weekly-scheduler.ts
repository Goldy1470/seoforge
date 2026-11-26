import { schedules } from "@trigger.dev/sdk";
import { createServiceClient } from "../../app/lib/db/client";
import { REPORTING_SUBSCRIPTION_STATUSES, triggerWeeklySites } from "../../app/lib/agent/scheduling";
import { weeklySiteRun } from "./weekly";

export const weeklyScheduler = schedules.task({
  id: "rankra-weekly-scheduler",
  cron: { pattern: "0 6 * * 1", timezone: "UTC" },
  run: async ({ timestamp }) => {
    const db = createServiceClient();
    if (!db) return { triggered: 0, skipped: 0, reason: "database_unavailable" };
    const [{ data: subscriptions, error: subscriptionError }, { data: sites, error: siteError }] = await Promise.all([
      db.from("subscriptions").select("org_id,status").in("status", [...REPORTING_SUBSCRIPTION_STATUSES]),
      db.from("sites").select("id,org_id,status,settings").eq("status", "active"),
    ]);
    if (subscriptionError) throw new Error(subscriptionError.message);
    if (siteError) throw new Error(siteError.message);
    const selected = await triggerWeeklySites({
      sites: (sites ?? []) as { id: string; org_id: string; status: string; settings: Record<string, unknown> }[],
      subscriptions: subscriptions ?? [],
      date: timestamp,
      trigger: async (site, key) => weeklySiteRun.trigger(
        { orgId: site.org_id, siteId: site.id, dryRun: false, killSwitch: false, idempotencyKey: key },
        { idempotencyKey: `weekly:${key}`, concurrencyKey: site.org_id },
      ),
    });
    return selected;
  },
});
