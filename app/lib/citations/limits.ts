import { checkUsageAgainstPlan, zeroUsage } from "@/lib/tools/billing";
import type { PlanConfig } from "@/lib/tools/billing/types";
import { planById } from "@/lib/tools/billing/plans";

export function canRunCitationCheck(
  planId: string,
  checksThisMonth: number,
): { allowed: boolean; reason?: string; remaining?: number } {
  const usage = { ...zeroUsage(), aiCitationChecksThisMonth: checksThisMonth + 1 };
  const r = checkUsageAgainstPlan(planId, usage);
  if (!r.allowed) return r;
  const plan = planById(planId) as PlanConfig | undefined;
  const cap = plan?.limits.ai_citation_checks_per_month;
  if (cap !== undefined && checksThisMonth >= cap) {
    return { allowed: false, reason: "Monthly AI answer check limit reached." };
  }
  return { allowed: true, ...(cap !== undefined ? { remaining: cap - checksThisMonth } : {}) };
}
