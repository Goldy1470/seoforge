import { planById } from "./plans";
import type { BillingCheckResult, UsageSnapshot } from "./types";

export function checkSubscriptionActive(status: string | null | undefined): BillingCheckResult {
  if (status === "active") return { allowed: true, allowWrites: true, mode: "agent" };
  if (status === "trialing") return { allowed: true, allowWrites: false, reason: "Your trial is report-only until a paid plan is active.", mode: "agent" };
  if (status === "past_due") return { allowed: true, allowWrites: false, reason: "Payment is past due. Reports continue, but site writes are paused.", mode: "report" };
  if (!status) {
    return {
      allowed: false,
      reason: "No active subscription — report mode only.",
      mode: "report",
    };
  }
  return { allowed: false, allowWrites: false, reason: "Subscription is not active — report mode only.", mode: "report" };
}

function overLimit(usage: number, limit: number | undefined, label: string): BillingCheckResult | null {
  if (limit === undefined) return null;
  if (usage > limit) return { allowed: false, reason: `${label} limit exceeded`, mode: "agent" };
  return null;
}

export function checkUsageAgainstPlan(planId: string, usage: UsageSnapshot): BillingCheckResult {
  const plan = planById(planId);
  if (!plan) return { allowed: false, reason: "Unknown plan", mode: "agent" };
  const lim = plan.limits;
  const checks: Array<BillingCheckResult | null> = [
    overLimit(usage.sites, lim.sites, "Site"),
    overLimit(usage.changesThisWeek, lim.changes_per_week, "Weekly change"),
    overLimit(usage.pagesFetched, lim.pages_fetched, "Pages fetched"),
    overLimit(usage.newDraftsThisMonth, lim.new_drafts_per_month, "New drafts"),
    overLimit(usage.aiCitationChecksThisMonth, lim.ai_citation_checks_per_month, "AI citation check"),
    overLimit(usage.botEventsThisMonth, lim.bot_events_per_month, "Bot event"),
    overLimit(usage.seats, lim.seats, "Seat"),
    overLimit(usage.dataSpendMicro, lim.data_spend_micro, "Data spend"),
    overLimit(usage.llmTokens, lim.llm_tokens, "LLM token"),
  ];
  for (const c of checks) {
    if (c) return c;
  }
  return { allowed: true, mode: "agent" };
}

export function checkAgentBilling(
  planId: string | null | undefined,
  status: string | null | undefined,
  usage: UsageSnapshot,
): BillingCheckResult {
  const sub = checkSubscriptionActive(status);
  if (!sub.allowed) return sub;
  if (!planId) return { allowed: false, reason: "Missing plan", mode: "report" };
  const usageGate = checkUsageAgainstPlan(planId, usage);
  return {
    ...usageGate,
    allowWrites: usageGate.allowed && (sub.allowWrites ?? true),
    mode: sub.mode ?? usageGate.mode,
    ...(!usageGate.reason && sub.reason ? { reason: sub.reason } : {}),
  };
}
