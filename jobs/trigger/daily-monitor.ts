import { schemaTask } from "@trigger.dev/sdk";
import { z } from "zod";
import { runDailyMonitor } from "../../app/lib/agent/monitor";
import { createFakeSiteConnector } from "../../app/lib/tools/site/fake";

export const dailySiteMonitor = schemaTask({
  id: "rankra-daily-site-monitor",
  schema: z.object({ orgId: z.string(), siteId: z.string() }),
  run: async () => {
    const findings = await runDailyMonitor(createFakeSiteConnector());
    return { findings, llmUsed: false };
  },
});
