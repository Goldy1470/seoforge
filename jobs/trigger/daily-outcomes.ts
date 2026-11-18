import { schedules } from "@trigger.dev/sdk";
import { createServiceClient } from "../../app/lib/db/client";
import { createSupabaseOutcomeStore, createGscOutcomeReader, measureDueOutcomes } from "../../app/lib/core/outcomes/service";
import { loadSiteContext } from "../../app/lib/agent/context";
import { createComposioGsc } from "../../app/lib/tools/google/composio";

export const dailyOutcomeMeasurement = schedules.task({
  id: "rankra-daily-outcome-measurement",
  cron: { pattern: "0 8 * * *", timezone: "UTC" },
  run: async () => {
    const db = createServiceClient();
    if (!db) return { measured: 0, skipped: 0 };
    const { data: sites, error } = await db.from("sites").select("id,org_id,status,settings").eq("status", "active");
    if (error) throw new Error(error.message);
    let measured = 0;
    let skipped = 0;
    const store = createSupabaseOutcomeStore(db);
    for (const site of sites ?? []) {
      const settings = site.settings && typeof site.settings === "object" ? site.settings as Record<string, unknown> : {};
      if (settings.kill_switch === true) { skipped += 1; continue; }
      const context = await loadSiteContext(site.org_id, site.id, { client: db });
      if (!context.gscConnection || !process.env.COMPOSIO_API_KEY) { skipped += 1; continue; }
      const gsc = createComposioGsc({ apiKey: process.env.COMPOSIO_API_KEY });
      const reader = createGscOutcomeReader(gsc, async (orgId, siteId) => {
        const { data: row, error: siteError } = await db.from("sites").select("url").eq("org_id", orgId).eq("id", siteId).maybeSingle();
        if (siteError) throw new Error(siteError.message);
        return row?.url ?? null;
      });
      measured += await measureDueOutcomes(store, reader);
    }
    return { measured, skipped };
  },
});
