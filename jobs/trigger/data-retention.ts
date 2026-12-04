import { schedules } from "@trigger.dev/sdk";
import { createServiceClient } from "../../app/lib/db/client";
import { logApplicationError, logApplicationEvent } from "../../app/lib/observability/logger";

export const dataRetention = schedules.task({
  id: "rankra-data-retention",
  cron: { pattern: "30 3 * * *", timezone: "UTC" },
  run: async () => {
    const db = createServiceClient();
    if (!db) throw new Error("Supabase service access is not configured");
    const { data, error } = await db.rpc("run_data_retention");
    if (error) {
      logApplicationError(error, { route: "trigger.data-retention" });
      throw new Error("Data retention cleanup failed");
    }
    logApplicationEvent({ route: "trigger.data-retention", event: "retention.completed", attributes: data as Record<string, string | number | boolean> });
    return data;
  },
});
