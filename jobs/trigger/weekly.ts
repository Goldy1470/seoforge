import { schemaTask } from "@trigger.dev/sdk";
import { z } from "zod";
import { runWeeklyCycle } from "../../app/lib/agent/cycle";
import { createAgentRunStore } from "../../app/lib/agent/store";
import { createAnthropicPlanner } from "../../app/lib/agent/llm";
import { loadSiteContext } from "../../app/lib/agent/context";
import { createSiteConnector } from "../../app/lib/tools/site/factory";
import { createComposioGsc, createComposioGa4 } from "../../app/lib/tools/google/composio";
import { createTregDataProvider } from "../../app/lib/tools/data/treg-provider";
import { createServiceClient } from "../../app/lib/db/client";
import { createRepositories } from "../../app/lib/db/repos";
import { createChangeLog } from "../../app/lib/db/repos/changes";
import { DEFAULT_LIMITS } from "../../app/lib/agent/limits";
import { createAndSaveWeeklyReport } from "../../app/lib/email/report-data";
import { deliverWeeklyReport } from "../../app/lib/email/deliver-weekly";
import { weeklyReportAdmins } from "../../app/lib/email/recipients";
import { getNotificationPreference } from "../../app/lib/email/preferences";
import { createEnvMailer } from "../../app/lib/email/send";
import type { WeeklyReportSnapshot } from "../../app/lib/email/weekly-report";
import { armAppliedOutcomes, createSupabaseOutcomeStore } from "../../app/lib/core/outcomes/service";
import { waitForRunApprovals } from "./approval-wait";
import { REPORTING_SUBSCRIPTION_STATUSES } from "../../app/lib/agent/scheduling";
import { loadBillingUsage } from "../../app/lib/billing/usage";
import { checkSubscriptionActive } from "../../app/lib/tools/billing/check";
import { logApplicationError } from "../../app/lib/observability/logger";
import { randomUUID } from "node:crypto";
import { runWeeklyCitationBatch, createSupabaseCitationStore } from "../../app/lib/citations";
import { createAnthropicAnswerChecker } from "../../app/lib/citations/anthropic-answer";
import { deliverApprovalBatch } from "../../app/lib/email/deliver-approvals";
import { describeChange } from "../../app/lib/email/describe-change";
import { citationChecksAllowed } from "../../app/lib/citations/eligibility";
import { recordProductEvent } from "../../app/lib/analytics/product-events";
import { formatGa4ConversionLine, formatGa4OutcomeLines, readGa4Conversions } from "../../app/lib/report/ga4";

const payloadSchema = z.object({
  orgId: z.string(),
  siteId: z.string(),
  dryRun: z.boolean().default(true),
  killSwitch: z.boolean().default(false),
  idempotencyKey: z.string().optional(),
  llmTokenCap: z.number().int().min(1).max(DEFAULT_LIMITS.maxLlmTokens).optional(),
  skipCitationChecks: z.boolean().optional(),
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
      runLimits: { ...DEFAULT_LIMITS, maxLlmTokens: Math.min(DEFAULT_LIMITS.maxLlmTokens, payload.llmTokenCap ?? DEFAULT_LIMITS.maxLlmTokens) },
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
      try {
        const completedChanges = await repositories.changes.list(payload.orgId, { siteId: payload.siteId, limit: 500 });
        const thisRun = completedChanges.filter((change) => change.run_id === result.runId);
        if (thisRun.some((change) => change.status === "preview" || change.status === "draft")) {
          await recordProductEvent(db, { orgId: payload.orgId, siteId: payload.siteId, event: "first_preview_ready", idempotencyKey: `first-preview:${payload.orgId}` });
        }
        if (thisRun.some((change) => change.status === "applied")) {
          await recordProductEvent(db, { orgId: payload.orgId, siteId: payload.siteId, event: "first_change_applied", idempotencyKey: `first-change-applied:${payload.orgId}` });
        }
      } catch (error) {
        logApplicationError(error, { requestId: randomUUID(), orgId: payload.orgId, runId: result.runId, route: "trigger.weekly-site-run.product-events" });
      }
      try {
        const runChanges = await repositories.changes.list(payload.orgId, { siteId: payload.siteId, limit: 500 });
        const changeById = new Map(runChanges.filter((change) => change.run_id === result.runId).map((change) => [change.id, change]));
        const pendingApprovals = (await repositories.approvals.list(payload.orgId, { siteId: payload.siteId, limit: 500 }))
          .filter((approval) => approval.status === "pending" && approval.change_id && changeById.has(approval.change_id));
        await deliverApprovalBatch({ orgId: payload.orgId, siteId: payload.siteId, runId: result.runId,
          siteName: String(context.site.settings.site_name ?? context.site.settings.name ?? new URL(context.site.url).hostname),
          drafts: pendingApprovals.flatMap((approval) => {
            const change = approval.change_id ? changeById.get(approval.change_id) : undefined;
            return change ? [{ approvalId: approval.id, title: describeChange(change.field, change.target_url), reason: change.reason ?? "Review this suggested update." }] : [];
          }),
        }, { db, mailer: createEnvMailer(), admins: () => weeklyReportAdmins(payload.orgId),
          appUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "https://rankra.ai", signingSecret: process.env.EMAIL_ACTION_TOKEN_SECRET ?? "" });
      } catch (error) {
        logApplicationError(error, { requestId: randomUUID(), orgId: payload.orgId, runId: result.runId, route: "trigger.weekly-site-run.approval-email" });
      }
      await armAppliedOutcomes(createSupabaseOutcomeStore(db));
      let ga4Line = "GA4 isn't connected yet. Connect Google Analytics to see organic and AI referral conversions.";
      const ga4PropertyId = String(context.site.settings.ga4_property_id ?? "");
      const ga4Events = Array.isArray(context.site.settings.ga4_key_events) ? context.site.settings.ga4_key_events.filter((event): event is string => typeof event === "string") : [];
      if (ga4PropertyId && process.env.COMPOSIO_API_KEY) {
        try {
          const summary = await readGa4Conversions({ analytics: createComposioGa4({ apiKey: process.env.COMPOSIO_API_KEY }), orgId: payload.orgId,
            propertyId: ga4PropertyId, events: ga4Events });
          ga4Line = formatGa4ConversionLine({ summary, connected: true });
        } catch (error) {
          ga4Line = "GA4 is configured, but its report could not be read this week. Check the connection and property access.";
          logApplicationError(error, { requestId: randomUUID(), orgId: payload.orgId, runId: result.runId, route: "trigger.weekly-site-run.ga4" });
        }
      }
      if (ga4PropertyId) {
        try {
          const since = new Date(Date.now() - 28 * 24 * 60 * 60_000).toISOString();
          const { data: matured, error: outcomeError } = await db.from("outcomes")
            .select("change_id,before_value,after_value,ga4_before_values,ga4_after_values,ga4_event_names")
            .eq("org_id", payload.orgId).eq("site_id", payload.siteId).not("verdict", "is", null).gte("measured_at", since)
            .order("measured_at", { ascending: false }).limit(20);
          if (outcomeError) throw new Error(outcomeError.message);
          const changeIds = (matured ?? []).map((row) => row.change_id).filter((id): id is string => Boolean(id));
          if (changeIds.length) {
            const { data: changes, error: changeError } = await db.from("site_changes").select("id,target_url,field").eq("org_id", payload.orgId).in("id", changeIds);
            if (changeError) throw new Error(changeError.message);
            const changeById = new Map((changes ?? []).map((change) => [change.id, change]));
            const lines = formatGa4OutcomeLines({ outcomes: (matured ?? []).flatMap((row) => {
              const change = changeById.get(row.change_id ?? "");
              if (!change || !Array.isArray(row.ga4_event_names) || row.ga4_event_names.length === 0) return [];
              return [{ targetUrl: change.target_url, field: change.field, beforeClicks: row.before_value === null ? null : Number(row.before_value),
                afterClicks: row.after_value === null ? null : Number(row.after_value), events: row.ga4_event_names,
                beforeEvents: row.ga4_before_values as Record<string, number> | null, afterEvents: row.ga4_after_values as Record<string, number> | null }];
            }).slice(0, 5) });
            if (lines.length) ga4Line = `${ga4Line} ${lines.join(" ")}`;
          }
        } catch (error) {
          logApplicationError(error, { requestId: randomUUID(), orgId: payload.orgId, runId: result.runId, route: "trigger.weekly-site-run.ga4-outcomes" });
        }
      }
      const saved = await createAndSaveWeeklyReport({
        db,
        orgId: payload.orgId,
        siteId: payload.siteId,
        siteName: String(context.site.settings.site_name ?? context.site.settings.name ?? new URL(context.site.url).hostname),
        gscConnected: Boolean(gsc),
        ga4Line,
        runId: result.runId,
      });
      const delivery = await deliverWeeklyReport(
        { orgId: payload.orgId, reportId: saved.reportId, snapshot: saved.snapshot as WeeklyReportSnapshot },
        {
          reports: repositories.reports,
          mailer: createEnvMailer(),
          recipients: async (orgId) => {
            const admins = await weeklyReportAdmins(orgId);
            const prefs = await Promise.all(admins.map(async (admin) => ({ admin, value: await getNotificationPreference(db, orgId, admin.userId) })));
            return prefs.filter(({ value }) => value.weekly_report_enabled).map(({ admin }) => admin.email);
          },
          appUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "https://rankra.ai",
        },
      );
      if (delivery.status === "failed") {
        logApplicationError(new Error(`Weekly report email failed: ${delivery.reason}`), {
          requestId: payload.idempotencyKey ?? randomUUID(), orgId: payload.orgId, runId: result.runId, route: "trigger.weekly-site-run.email",
        });
      }
      const citationGate = citationChecksAllowed({
        subscriptionStatus: subscription.status,
        skipRequested: payload.skipCitationChecks === true,
        hasAnswerModel: Boolean(process.env.ANTHROPIC_API_KEY),
        hasOverviewData: Boolean(data),
      });
      if (citationGate.allowed) {
        try {
          const apiAnswer = !process.env.ANTHROPIC_API_KEY ? undefined : createAnthropicAnswerChecker({
            onUsage: async (answerUsage) => {
              const tokenCost = Math.max(0, answerUsage.costMicro - answerUsage.webSearchRequests * 10_000);
              const { error: usageError } = await db.from("llm_usage").insert({ org_id: payload.orgId, site_id: payload.siteId,
                model: "claude-haiku-5-5", input_tokens: answerUsage.inputTokens, output_tokens: answerUsage.outputTokens, cost_micro: tokenCost });
              if (usageError) throw new Error("Could not record citation model usage");
              const { error: costError } = await db.from("provider_costs").insert({ org_id: payload.orgId, site_id: payload.siteId,
                provider: "anthropic", operation: "web_search_citation_check", cost_micro: answerUsage.webSearchRequests * 10_000,
                meta: { model: "claude-haiku-5-5", webSearchRequests: answerUsage.webSearchRequests } });
              if (costError) throw new Error("Could not record citation search cost");
            },
          });
          await runWeeklyCitationBatch({
            orgId: payload.orgId, siteId: payload.siteId, siteUrl: context.site.url, planId: context.plan.id,
            checksThisMonth: usage.aiCitationChecksThisMonth, store: createSupabaseCitationStore(db, payload.orgId), maxQueries: 5,
            deps: { ...(apiAnswer ? { apiAnswer } : {}), ...(data ? { data } : {}), ...(gsc ? { gsc } : {}),
              trackedQuestions: context.businessProfile.tracked_questions, competitors: context.businessProfile.competitors },
          });
        } catch (error) {
          logApplicationError(error, { requestId: randomUUID(), orgId: payload.orgId, runId: result.runId, route: "trigger.weekly-site-run.citations" });
        }
      }
    }
    return result;
  },
});
