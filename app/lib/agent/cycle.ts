import { DEFAULT_LIMITS, limitExceeded } from "./limits";
import { observe, type ObserveDeps } from "./observe";
import { RANKRA_MODEL_ID, type Planner, type PlannerMode } from "./llm";
import { actOnPlan, type ActDeps } from "./act";
import { verifyChanges } from "./verify";
import { buildWeeklyReport } from "./report";
import type { AgentRunStore } from "./store";
import type { AgentRunPayload, RunLimits } from "./types";
import type { GuardrailContext as SiteGuardrails } from "../tools/site/types";
import type { BillingCheckResult } from "../tools/billing/types";
import { mapObservationToOpportunities, persistAndDedupeOpportunities, type OpportunityRepository, type OpportunityCandidate } from "./opportunities";
import type { Observation } from "./observe";
import type { AgentPlan } from "./plan-schema";
import type { ActResult } from "./act";
import type { VerifyResult } from "./verify";
import { estimateLlmCostMicro } from "../tools/billing/llm-cost";

export type BillingGate = () => BillingCheckResult;

export type WeeklyCycleDeps = ObserveDeps & {
  store: AgentRunStore;
  planner: Planner;
  runLimits?: RunLimits;
  guardrails: Omit<SiteGuardrails, "changesApplied"> & { changesApplied?: number };
  billingGate?: BillingGate;
  opportunityRepository?: OpportunityRepository;
  llmUsageRepository?: { insert(orgId: string, row: { site_id: string | null; model: string; input_tokens: number; output_tokens: number; cost_micro: number }): Promise<unknown> };
  pageSnapshots?: { insertMany(orgId: string, siteId: string, rows: Array<{ captured_at: string; url: string; snapshot: Record<string, unknown> }>): Promise<unknown> };
  actDeps?: Omit<ActDeps, "runId" | "siteName">;
  checkKillSwitch?: () => Promise<boolean>;
  afterAct?: (runId: string, result: ActResult) => Promise<void>;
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

  let run = await deps.store.create(payload.orgId, payload.siteId, deps.runLimits ?? DEFAULT_LIMITS, payload);
  const usage = { ...run.usage };
  if (run.step === "completed") return { runId: run.runId, report: String(run.payload.report ?? "Run completed."), plannerMode: run.payload.plannerMode as PlannerMode | undefined };
  if (run.step === "aborted") return { runId: run.runId, report: String(run.payload.reason ?? "Run aborted."), aborted: String(run.payload.reason ?? "aborted") };

  const shouldStop = async () => payload.killSwitch || (await deps.checkKillSwitch?.() ?? false);
  const stop = async () => {
    await deps.store.setStep(payload.orgId, run.runId, "aborted", { reason: "kill_switch" }, usage);
    return { runId: run.runId, report: "Run aborted (kill switch).", aborted: "kill_switch" } as WeeklyCycleResult;
  };
  if (await shouldStop()) return stop();

  let observation: Observation;
  let candidates: OpportunityCandidate[];
  if (run.step === "observe") {
    run = await deps.store.setStep(payload.orgId, run.runId, "observe", {}, usage);
    observation = await observe(deps, payload.orgId, payload.siteId, run.limits);
    usage.pagesFetched += observation.budgetUsed.pagesFetched;
    if (deps.pageSnapshots && observation.pages.length) await deps.pageSnapshots.insertMany(payload.orgId, payload.siteId, observation.pages.map((page) => ({
      captured_at: new Date().toISOString(), url: page.url,
      snapshot: { title: page.title, metaDescription: page.metaDescription, rubricScore: page.rubricScore, wordCount: page.wordCount, findings: page.findings, metrics: page.metrics, primaryQuery: page.primaryQuery },
    })));
    usage.dataSpendMicro += observation.budgetUsed.dataSpendMicro;
    const mapped = deps.siteContext ? mapObservationToOpportunities(observation, deps.siteContext) : [];
    candidates = deps.opportunityRepository && mapped.length
      ? await persistAndDedupeOpportunities(payload.orgId, payload.siteId, mapped, deps.opportunityRepository, 5)
      : mapped.slice(0, 5);
    run = await deps.store.setStep(payload.orgId, run.runId, "plan", { observation, opportunities: candidates }, usage);
  } else {
    observation = run.payload.observation as Observation;
    candidates = (run.payload.opportunities ?? []) as OpportunityCandidate[];
  }

  const planTokenCap = Math.min(run.limits.maxLlmTokens, deps.siteContext?.plan.limits.llm_tokens ?? run.limits.maxLlmTokens);
  const plannerProfile = deps.siteContext ? {
    name: String(deps.siteContext.site.settings.site_name ?? deps.siteContext.site.settings.name ?? new URL(deps.siteContext.site.url).hostname),
    businessDescription: deps.siteContext.businessProfile.business_description,
    services: deps.siteContext.businessProfile.services,
    locations: deps.siteContext.businessProfile.locations,
    brandVoiceNotes: deps.siteContext.settings.brandVoiceNotes,
    topicsToAvoid: deps.siteContext.settings.topicsToAvoid,
  } : undefined;
  let plan: AgentPlan;
  let plannerMode: PlannerMode;
  let act: ActResult;
  let verify: VerifyResult;

  if (run.step === "act" || run.step === "verify" || run.step === "report") {
    plan = run.payload.plan as AgentPlan;
    plannerMode = run.payload.plannerMode as PlannerMode;
  } else {
    if (await shouldStop()) return stop();
    const tokenBudget = Math.max(0, planTokenCap - usage.llmTokens);
    const planned = await deps.planner.plan(observation, 5, candidates, plannerProfile, tokenBudget);
    plan = planned.plan;
    plannerMode = planned.mode;
    usage.llmTokens += planned.tokensUsed;
    if (deps.llmUsageRepository && (planned.inputTokens || planned.outputTokens)) {
      const inputTokens = planned.inputTokens ?? 0;
      const outputTokens = planned.outputTokens ?? 0;
      await deps.llmUsageRepository.insert(payload.orgId, {
        site_id: payload.siteId,
        model: planned.mode === "model" ? RANKRA_MODEL_ID : planned.mode,
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        cost_micro: estimateLlmCostMicro(inputTokens, outputTokens),
      });
    }
    const exceeded = limitExceeded(usage, { ...run.limits, maxLlmTokens: planTokenCap });
    if (exceeded) {
      await deps.store.setStep(payload.orgId, run.runId, "aborted", { reason: exceeded }, usage);
      return { runId: run.runId, report: `Run aborted: ${exceeded}.`, aborted: exceeded };
    }
    run = await deps.store.setStep(payload.orgId, run.runId, "act", { observation, opportunities: candidates, plan, plannerMode, plannerDropped: planned.dropped ?? [] }, usage);
  }

  if (run.step === "act") {
    if (await shouldStop()) return stop();
    const writeGate = deps.billingGate?.();
    const guardCtx: SiteGuardrails = { orgId: payload.orgId, siteId: payload.siteId, dryRun: payload.dryRun, killSwitch: payload.killSwitch,
      protectedPaths: deps.guardrails.protectedPaths, maxChangesPerRun: deps.guardrails.maxChangesPerRun,
      changesApplied: deps.guardrails.changesApplied ?? 0, autonomy: deps.guardrails.autonomy,
      billingAllowsWrites: writeGate ? (writeGate.allowWrites ?? writeGate.allowed) : true,
      billingWritePauseReason: writeGate?.reason };
    act = await actOnPlan(deps.site, guardCtx, plannerMode === "rules_only" ? [] : plan.opportunities, usage, { ...deps.actDeps, runId: run.runId, siteName: plannerProfile?.name });
    usage.changes += act.applied + act.drafts;
    if (await shouldStop()) return stop();
    await deps.afterAct?.(run.runId, act);
    run = await deps.store.setStep(payload.orgId, run.runId, "verify", { act }, usage);
  } else act = run.payload.act as ActResult;

  if (run.step === "verify") {
    if (await shouldStop()) return stop();
    verify = verifyChanges(act);
    run = await deps.store.setStep(payload.orgId, run.runId, "report", { verify }, usage);
  } else verify = run.payload.verify as VerifyResult;

  if (run.step === "report" && await shouldStop()) return stop();
  const report = buildWeeklyReport({ observation, plan, act, verify, plannerMode });
  await deps.store.setStep(payload.orgId, run.runId, "completed", { report, plannerMode }, usage);
  return { runId: run.runId, report, plannerMode };
}
