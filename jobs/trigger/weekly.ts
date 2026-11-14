import { schemaTask } from "@trigger.dev/sdk";
import { z } from "zod";
import { runWeeklyCycle } from "../../app/lib/agent/cycle";
import { createMemoryAgentRunStore } from "../../app/lib/agent/store";
import { createFakePlanner } from "../../app/lib/agent/llm";
import { createFakeSiteConnector } from "../../app/lib/tools/site/fake";
import { createFakeGsc } from "../../app/lib/tools/google/fake";

const payloadSchema = z.object({
  orgId: z.string(),
  siteId: z.string(),
  dryRun: z.boolean().default(true),
  killSwitch: z.boolean().default(false),
});

/** Weekly SEO agent — wire real connectors in Phase 6 (per-site config). */
export const weeklySiteRun = schemaTask({
  id: "rankra-weekly-site-run",
  schema: payloadSchema,
  retry: { maxAttempts: 2 },
  run: async (payload) => {
    return runWeeklyCycle(payload, {
      store: createMemoryAgentRunStore(),
      planner: createFakePlanner(),
      site: createFakeSiteConnector(),
      gsc: createFakeGsc(),
      guardrails: {
        orgId: payload.orgId,
        siteId: payload.siteId,
        dryRun: payload.dryRun,
        killSwitch: payload.killSwitch,
        protectedPaths: [],
        maxChangesPerRun: 25,
        autonomy: "auto_low",
      },
    });
  },
});
