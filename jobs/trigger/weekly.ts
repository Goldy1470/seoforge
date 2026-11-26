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
import { deliverWeeklyReport } from "../../app/lib/email/deliver-weekly";
import { weeklyReportRecipients } from "../../app/lib/email/recipients";
import { createEnvMailer } from "../../app/lib/email/send";
import type { WeeklyReportSnapshot } from "../../app/lib/email/weekly-report";
import { armAppliedOutcomes, createSupabaseOutcomeStore } from "../../app/lib/core/outcomes/service";
import { waitForRunApprovals } from "./approval-wait";
import { REPORTING_SUBSCRIPTION_STATUSES } from "../../app/lib/agent/scheduling";
import { loadBillingUsage } from "../../app/lib/billing/usage";
import { checkSubscriptionActive } from "../../app/lib/tools/billing/check";
import { logApplicationError } from "../../app/lib/observability/logger";
import { randomUUID } from "node:crypto";

const payloadSchema = z.object({
  orgId: z.string(),
  siteId: z.string(),
  dryRun: z.boolean().default(true),
  killSwitch: z.boolean().default(false),
  idempotencyKey: z.string().optional(),
});

/** Weekly SEO agent — connector and observation data are loaded per site. */
export const weeklySiteRun = schemaTask({
  id: "rankra-weekly-site-run",
  schema: payloadSchema,
  retry: { maxAttempts: 2 },
  concurrency: { perKey: 2 },
  run: async (payload) => {
    const db = createServiceClient();
    if (!db) throw new Error("Supabase service access is not configured");
    const context = await loadSiteContext(payload.orgId, payload.siteId);
    const { data: subscription, error: subscriptionError } = await db.from("subscriptions").select("id,plan_id,status")
      .eq("org_id", payload.orgId).in("status", [...REPORTING_SUBSCRIPTION_STATUSES]).limit(1).maybeSingle();
    if (subscriptionError) throw new Error(subscriptionError.message);
    if (!subscription || context.site.status !== "active") return { runId: "skipped", report: "Site is inactive or has no active subscription.", aborted: "subscription_or_site_inactive" };
    const subscriptionGate = checkSubscriptionActive(subscription.status);
    const usage = await loadBillingUsage(db, payload.orgId);
    const writeGate = subscriptionGate.allowWrites === true;
    const site = createSiteConnector(context);
    const gsc = context.gscConnection && process.env.COMPOSIO_API_KEY
      ? createComposioGsc({ apiKey: process.env.COMPOSIO_API_KEY })
      : undefined;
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
      dryRun: payload.dryRun || context.settings.dryRun || !writeGate,
      killSwitch: payload.killSwitch || context.settings.killSwitch,
    };
    const sitePaused = async () => {
      const { data: current, error } = await db.from("sites").select("status,settings").eq("org_id", payload.orgId).eq("id", payload.siteId).maybeSingle();
      if (error) throw new Error(error.message);
      const settings = current?.settings && typeof current.settings === "object" ? current.settings as Record<string, unknown> : {};
      return !current || current.status !== "active" || settings.kill_switch === true;
    };
    let result: Awaited<ReturnType<typeof runWeeklyCycle>>;
    try {
      result = await runWeeklyCycle(effectivePayload, {
      store: createAgentRunStore(db),
      planner: createAnthropicPlanner(),
      ...(repositories ? { opportunityRepository: repositories.opportunities } : {}),
      ...(repositories ? { llmUsageRepository: repositories.llmUsage } : {}),
      pageSnapshots: {
        async insertMany(orgId, siteId, rows) {
          const { error } = await db.from("page_snapshots").insert(rows.map((row) => ({ org_id: orgId, site_id: siteId, ...row })));
          if (error) throw new Error(error.message);
        },
      },
      ...(repositories && db ? { actDeps: {
        changeLog: createChangeLog(db),
        approvals: {
          insert: async (orgId: string, row: { site_id: string; change_id: string; status: "pending"; requested_by: string | null; decided_by: null; decided_at: null }) => {
            const existing = (await repositories.approvals.list(orgId, { siteId: row.site_id, limit: 500 })).find((approval) => approval.change_id === row.change_id);
            return existing ?? repositories.approvals.insert(orgId, row);
          },
        },
        alerts: repositories.alerts,
        auditLog: repositories.auditLog,
        isKillSwitchActive: sitePaused,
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
        maxChangesPerRun: Math.max(0, Math.min(context.settings.weeklyChangeCap, (context.plan.limits.changes_per_week ?? DEFAULT_LIMITS.maxChanges) - usage.changesThisWeek)),
        maxDraftsPerMonth: context.plan.limits.new_drafts_per_month,
        draftsThisMonth: usage.newDraftsThisMonth,
        autonomy: context.settings.autonomy,
      },
      billingGate: () => ({
        allowed: true,
        allowWrites: writeGate,
        mode: writeGate ? "agent" : "report",
        ...(!writeGate ? { reason: subscriptionGate.reason ?? "Site writes are paused; reports continue." } : {}),
      }),
      ...(repositories && db ? {
        checkKillSwitch: sitePaused,
        afterAct: async (runId) => { await waitForRunApprovals(db, payload.orgId, payload.siteId, runId); },
      } : {}),
      });
    } catch (error) {
      logApplicationError(error, { requestId: payload.idempotencyKey ?? randomUUID(), orgId: payload.orgId, runId: payload.idempotencyKey, route: "trigger.weekly-site-run" });
      throw error;
    }
    if (repositories && db) {
      await armAppliedOutcomes(createSupabaseOutcomeStore(db));
      const saved = await createAndSaveWeeklyReport({
        db,
        orgId: payload.orgId,
        siteId: payload.siteId,
        siteName: String(context.site.settings.site_name ?? context.site.settings.name ?? new URL(context.site.url).hostname),
        gscConnected: Boolean(gsc),
        runId: result.runId,
      });
      const delivery = await deliverWeeklyReport(
        { orgId: payload.orgId, reportId: saved.reportId, snapshot: saved.snapshot as WeeklyReportSnapshot },
        {
          reports: repositories.reports,
          mailer: createEnvMailer(),
          recipients: (orgId) => weeklyReportRecipients(orgId),
          appUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "https://rankra.ai",
        },
      );
      if (delivery.status === "failed") {
        logApplicationError(new Error(`Weekly report email failed: ${delivery.reason}`), {
          requestId: payload.idempotencyKey ?? randomUUID(), orgId: payload.orgId, runId: result.runId, route: "trigger.weekly-site-run.email",
        });
      }
    }
    return result;
  },
});
