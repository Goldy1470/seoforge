import type { OrgSubscription } from "../tools/billing/gate";

export interface SubscriptionStore {
  get(orgId: string): Promise<OrgSubscription | null>;
  upsert(row: OrgSubscription): Promise<OrgSubscription>;
}

export function createMemorySubscriptionStore(): SubscriptionStore {
  const map = new Map<string, OrgSubscription>();
  return {
    async get(orgId) {
      return map.get(orgId) ?? null;
    },
    async upsert(row) {
      map.set(row.orgId, row);
      return row;
    },
  };
}
