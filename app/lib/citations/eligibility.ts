/**
 * Whether the weekly job may spend money on AI answer checks for this org.
 * Past-due and cancelled accounts still get their weekly report, but no new
 * paid checks; at least one real source must be configured.
 */
export function citationChecksAllowed(input: {
  subscriptionStatus: string;
  skipRequested: boolean;
  hasAnswerModel: boolean;
  hasOverviewData: boolean;
}): { allowed: boolean; reason?: string } {
  if (input.skipRequested) return { allowed: false, reason: "skipped_by_request" };
  if (input.subscriptionStatus !== "active" && input.subscriptionStatus !== "trialing") {
    return { allowed: false, reason: "subscription_not_active" };
  }
  if (!input.hasAnswerModel && !input.hasOverviewData) return { allowed: false, reason: "no_source_configured" };
  return { allowed: true };
}
