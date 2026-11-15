import { checkUsageAgainstPlan, zeroUsage } from "@/lib/tools/billing";
import type { PlanConfig } from "@/lib/tools/billing/plans";
import { planById } from "@/lib/tools/billing/plans";

export function canRunCitationCheck(planId: string, checksThisMonth: number): { allowed: boolean; reason?: string } {
  const usage = { ...zeroUsage(), aiCitationChecksThisMonth: checksThisMonth + 1 };
  const r = checkUsageAgainstPlan(planId, usage);
  if (!r.allowed) return r;
  const plan = planById(planId) as PlanConfig | undefined;
  const cap = plan?.limits.ai_citation_checks_per_month;
  if (cap !== undefined && checksThisMonth >= cap) {
    return { allowed: false, reason: "Monthly AI citation check cap reached" };
  }
  return { allowed: true };
}
