import { planById } from "./plans";
import type { BillingCheckResult, UsageSnapshot } from "./types";

export function checkSubscriptionActive(status: string | null | undefined): BillingCheckResult {
  if (!status || !["active", "trialing"].includes(status)) {
    return { allowed: false, reason: "No active subscription — report mode only." };
  }
  return { allowed: true };
}

export function checkUsageAgainstPlan(
  planId: string,
  usage: UsageSnapshot,
): BillingCheckResult {
  const plan = planById(planId);
  if (!plan) return { allowed: false, reason: "Unknown plan" };
  const lim = plan.limits;
  if (lim.sites !== undefined && usage.sites > lim.sites) {
    return { allowed: false, reason: "Site limit exceeded" };
  }
  if (lim.changes_per_week !== undefined && usage.changesThisWeek > lim.changes_per_week) {
    return { allowed: false, reason: "Weekly change limit exceeded" };
  }
  if (lim.data_spend_micro !== undefined && usage.dataSpendMicro > lim.data_spend_micro) {
    return { allowed: false, reason: "Data spend cap exceeded" };
  }
  return { allowed: true };
}
