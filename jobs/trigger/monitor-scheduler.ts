import { schedules } from "@trigger.dev/sdk";
import { createServiceClient } from "../../app/lib/db/client";
import { dailySiteMonitor } from "./daily-monitor";

export const monitorScheduler = schedules.task({
  id: "rankra-monitor-scheduler",
  cron: { pattern: "0 7 * * *", timezone: "UTC" },
  run: async () => {
    const db = createServiceClient();
    if (!db) return { triggered: 0 };
    const { data: sites, error } = await db.from("sites").select("id,org_id,settings").eq("status", "active");
    if (error) throw new Error(error.message);
    const activeSites = (sites ?? []).filter((site) => {
      const settings = site.settings && typeof site.settings === "object" ? site.settings as Record<string, unknown> : {};
      return settings.kill_switch !== true;
    });
    for (const site of activeSites) {
      await dailySiteMonitor.trigger({ orgId: site.org_id, siteId: site.id }, {
        idempotencyKey: `monitor:${site.id}:${new Date().toISOString().slice(0, 10)}`,
        concurrencyKey: site.org_id,
      });
    }
    return { triggered: activeSites.length };
  },
});
