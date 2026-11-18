import { schemaTask } from "@trigger.dev/sdk";
import { z } from "zod";
import { runWeeklyCycle } from "../../app/lib/agent/cycle";
import { createAgentRunStore } from "../../app/lib/agent/store";
import { createAnthropicPlanner } from "../../app/lib/agent/llm";
import { loadSiteContext } from "../../app/lib/agent/context";
import { createSiteConnector } from "../../app/lib/tools/site/factory";
import { createComposioGsc } from "../../app/lib/tools/google/composio";
import { createTregDataProvider } from "../../app/lib/tools/data/treg-provider";
import { createServiceClient } from "../../app/lib/db/client";
import { createRepositories } from "../../app/lib/db/repos";
import { createChangeLog } from "../../app/lib/db/repos/changes";
import { DEFAULT_LIMITS } from "../../app/lib/agent/limits";
import { createAndSaveWeeklyReport } from "../../app/lib/email/report-data";
import { armAppliedOutcomes, createSupabaseOutcomeStore } from "../../app/lib/core/outcomes/service";

const payloadSchema = z.object({
  orgId: z.string(),
  siteId: z.string(),
  dryRun: z.boolean().default(true),
  killSwitch: z.boolean().default(false),
});

/** Weekly SEO agent — connector and observation data are loaded per site. */
export const weeklySiteRun = schemaTask({
  id: "rankra-weekly-site-run",
  schema: payloadSchema,
  retry: { maxAttempts: 2 },
  run: async (payload) => {
    const context = await loadSiteContext(payload.orgId, payload.siteId);
    const site = createSiteConnector(context);
    const gsc = context.gscConnection && process.env.COMPOSIO_API_KEY
      ? createComposioGsc({ apiKey: process.env.COMPOSIO_API_KEY })
      : undefined;
    const db = createServiceClient();
    const repositories = db ? createRepositories(db) : null;
    const configuredSpendCap = context.plan.limits.data_spend_micro ?? DEFAULT_LIMITS.maxDataSpendMicro;
    const spendCap = Math.min(configuredSpendCap, DEFAULT_LIMITS.maxDataSpendMicro);
    const data = process.env.TREG_TOKEN && spendCap > 0
      ? createTregDataProvider({
          token: process.env.TREG_TOKEN,
          onCost: async (record) => {
            if (!repositories) return;
            await repositories.providerCosts.insert(record.orgId, {
              site_id: record.siteId ?? null,
              provider: "treg.to",
              operation: record.endpointId,
              cost_micro: record.costMicro,
              meta: {},
            });
          },
        })
      : undefined;
    const effectivePayload = {
      ...payload,
      dryRun: payload.dryRun || context.settings.dryRun,
      killSwitch: payload.killSwitch || context.settings.killSwitch,
    };
    const result = await runWeeklyCycle(effectivePayload, {
      store: createAgentRunStore(),
      planner: createAnthropicPlanner(),
      ...(repositories ? { opportunityRepository: repositories.opportunities } : {}),
      ...(repositories ? { llmUsageRepository: repositories.llmUsage } : {}),
      ...(repositories && db ? { actDeps: {
        changeLog: createChangeLog(db),
        approvals: repositories.approvals,
        alerts: repositories.alerts,
        auditLog: repositories.auditLog,
      } } : {}),
      site,
      siteContext: context,
      ...(gsc ? { gsc } : {}),
      ...(data ? { data } : {}),
      guardrails: {
        orgId: payload.orgId,
        siteId: payload.siteId,
        dryRun: effectivePayload.dryRun,
        killSwitch: effectivePayload.killSwitch,
        protectedPaths: context.settings.protectedPaths,
        maxChangesPerRun: Math.min(context.settings.weeklyChangeCap, context.plan.limits.changes_per_week ?? DEFAULT_LIMITS.maxChanges),
        autonomy: context.settings.autonomy,
      },
    });
    if (repositories && db) {
      await armAppliedOutcomes(createSupabaseOutcomeStore(db));
      await createAndSaveWeeklyReport({
        db,
        orgId: payload.orgId,
        siteId: payload.siteId,
        siteName: String(context.site.settings.site_name ?? context.site.settings.name ?? new URL(context.site.url).hostname),
        gscConnected: Boolean(gsc),
      });
    }
    return result;
  },
});
