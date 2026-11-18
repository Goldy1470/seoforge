import { DEFAULT_LIMITS, limitExceeded } from "./limits";
import { compactObservationSnapshot, observe, type ObserveDeps } from "./observe";
import { RANKRA_MODEL_ID, type Planner, type PlannerMode } from "./llm";
import { actOnPlan, type ActDeps } from "./act";
import { verifyChanges } from "./verify";
import { buildWeeklyReport } from "./report";
import type { AgentRunStore } from "./store";
import type { AgentRunPayload } from "./types";
import type { GuardrailContext as SiteGuardrails } from "../tools/site/types";
import type { BillingCheckResult } from "../tools/billing/types";
import { mapObservationToOpportunities, persistAndDedupeOpportunities, type OpportunityRepository } from "./opportunities";

export type BillingGate = () => BillingCheckResult;

export type WeeklyCycleDeps = ObserveDeps & {
  store: AgentRunStore;
  planner: Planner;
  guardrails: Omit<SiteGuardrails, "changesApplied"> & { changesApplied?: number };
  billingGate?: BillingGate;
  opportunityRepository?: OpportunityRepository;
  llmUsageRepository?: { insert(orgId: string, row: { site_id: string | null; model: string; input_tokens: number; output_tokens: number }): Promise<unknown> };
  actDeps?: Omit<ActDeps, "runId" | "siteName">;
};

export type WeeklyCycleResult = {
  runId: string;
  report: string;
  aborted?: string;
  plannerMode?: PlannerMode;
};

export async function runWeeklyCycle(
  payload: AgentRunPayload,
  deps: WeeklyCycleDeps,
): Promise<WeeklyCycleResult> {
  if (deps.billingGate) {
    const gate = deps.billingGate();
    if (!gate.allowed) {
      return {
        runId: "billing-blocked",
        report: gate.reason ?? "Billing gate blocked agent work.",
        aborted: "billing",
      };
    }
  }

  const run = await deps.store.create(payload.orgId, payload.siteId, DEFAULT_LIMITS, payload);
  const usage = { ...run.usage };

  if (payload.killSwitch) {
    await deps.store.setStep(payload.orgId, run.runId, "aborted", { reason: "kill_switch" }, usage);
    return { runId: run.runId, report: "Run aborted (kill switch).", aborted: "kill_switch" };
  }

  await deps.store.setStep(payload.orgId, run.runId, "observe", {}, usage);
  const observation = await observe(deps, payload.orgId, payload.siteId, run.limits);
  usage.pagesFetched += observation.budgetUsed.pagesFetched;
  usage.dataSpendMicro += observation.budgetUsed.dataSpendMicro;

  const mapped = deps.siteContext ? mapObservationToOpportunities(observation, deps.siteContext) : [];
  const candidates = deps.opportunityRepository && mapped.length
    ? await persistAndDedupeOpportunities(payload.orgId, payload.siteId, mapped, deps.opportunityRepository, 5)
    : mapped.slice(0, 5);
  await deps.store.setStep(payload.orgId, run.runId, "plan", {
    observation: compactObservationSnapshot(observation),
    opportunities: candidates,
  }, usage);
  const planTokenCap = Math.min(run.limits.maxLlmTokens, deps.siteContext?.plan.limits.llm_tokens ?? run.limits.maxLlmTokens);
  const tokenBudget = Math.max(0, planTokenCap - usage.llmTokens);
  const plannerProfile = deps.siteContext ? {
    name: String(deps.siteContext.site.settings.site_name ?? deps.siteContext.site.settings.name ?? new URL(deps.siteContext.site.url).hostname),
    businessDescription: String(deps.siteContext.site.settings.business_description ?? deps.siteContext.site.settings.businessDescription ?? ""),
    brandVoiceNotes: deps.siteContext.settings.brandVoiceNotes,
    topicsToAvoid: deps.siteContext.settings.topicsToAvoid,
  } : undefined;
  const plannerResult = await deps.planner.plan(observation, 5, candidates, plannerProfile, tokenBudget);
  const { plan, tokensUsed } = plannerResult;
  usage.llmTokens += tokensUsed;
  if (deps.llmUsageRepository && (plannerResult.inputTokens || plannerResult.outputTokens)) {
    await deps.llmUsageRepository.insert(payload.orgId, {
      site_id: payload.siteId,
      model: plannerResult.mode === "model" ? RANKRA_MODEL_ID : plannerResult.mode,
      input_tokens: plannerResult.inputTokens ?? 0,
      output_tokens: plannerResult.outputTokens ?? 0,
    });
  }

  const exceeded = limitExceeded(usage, { ...run.limits, maxLlmTokens: planTokenCap });
  if (exceeded) {
    await deps.store.setStep(payload.orgId, run.runId, "aborted", { reason: exceeded }, usage);
    return { runId: run.runId, report: `Run aborted: ${exceeded}.`, aborted: exceeded };
  }

  await deps.store.setStep(payload.orgId, run.runId, "act", {
    plannerMode: plannerResult.mode,
    plannerDropped: plannerResult.dropped ?? [],
  }, usage);
  const guardCtx: SiteGuardrails = {
    orgId: payload.orgId,
    siteId: payload.siteId,
    dryRun: payload.dryRun,
    killSwitch: payload.killSwitch,
    protectedPaths: deps.guardrails.protectedPaths,
    maxChangesPerRun: deps.guardrails.maxChangesPerRun,
    changesApplied: deps.guardrails.changesApplied ?? 0,
    autonomy: deps.guardrails.autonomy,
    billingAllowsWrites: deps.billingGate ? deps.billingGate().allowed : true,
  };
  const act = await actOnPlan(deps.site, guardCtx, plannerResult.mode === "rules_only" ? [] : plan.opportunities, usage, {
    ...deps.actDeps,
    runId: run.runId,
    siteName: plannerProfile?.name,
  });
  usage.changes += act.applied + act.drafts;

  await deps.store.setStep(payload.orgId, run.runId, "verify", {}, usage);
  const verify = verifyChanges(act);

  await deps.store.setStep(payload.orgId, run.runId, "report", {}, usage);
  const report = buildWeeklyReport({ observation, plan, act, verify, plannerMode: plannerResult.mode });
  await deps.store.setStep(payload.orgId, run.runId, "completed", { report }, usage);

  return { runId: run.runId, report, plannerMode: plannerResult.mode };
}
