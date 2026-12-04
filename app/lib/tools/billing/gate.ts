import { checkAgentBilling } from "./check";
import type { BillingCheckResult, UsageSnapshot } from "./types";

export type OrgSubscription = {
  orgId: string;
  planId: string;
  status: string;
  externalId?: string | null;
  customerId?: string | null;
  cancelAtPeriodEnd?: boolean;
  currentPeriodEnd?: string | null;
};

export type BillingContext = {
  subscription: OrgSubscription | null;
  usage: UsageSnapshot;
};

export function gateAgentWork(ctx: BillingContext): BillingCheckResult {
  const s = ctx.subscription;
  return checkAgentBilling(s?.planId, s?.status, ctx.usage);
}

export function gateSiteWrites(ctx: BillingContext): BillingCheckResult {
  return gateAgentWork(ctx);
}
