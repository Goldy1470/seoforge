import type { OrgSubscription } from "../tools/billing/gate";

export interface SubscriptionStore {
  get(orgId: string): Promise<OrgSubscription | null>;
  upsert(row: OrgSubscription): Promise<OrgSubscription>;
  applyWebhook(eventId: string, row: OrgSubscription): Promise<boolean>;
}

export function createMemorySubscriptionStore(): SubscriptionStore {
  const map = new Map<string, OrgSubscription>();
  const eventIds = new Set<string>();
  return {
    async get(orgId) {
      return map.get(orgId) ?? null;
    },
    async upsert(row) {
      map.set(row.orgId, row);
      return row;
    },
    async applyWebhook(eventId, row) {
      if (eventIds.has(eventId)) return false;
      eventIds.add(eventId);
      map.set(row.orgId, row);
      return true;
    },
  };
}
