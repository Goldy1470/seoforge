import { describe, it, expect } from "vitest";
import { applyDodoWebhookEvent } from "./sync";
import { createMemorySubscriptionStore } from "./subscriptions";

describe("dodo webhook sync", () => {
  it("upserts subscription for org metadata", async () => {
    const store = createMemorySubscriptionStore();
    await applyDodoWebhookEvent(store, {
      type: "subscription.active",
      data: { metadata: { org_id: "org_1", plan_id: "growth" }, subscription_id: "sub_1", status: "active" },
    });
    const row = await store.get("org_1");
    expect(row?.planId).toBe("growth");
    expect(row?.status).toBe("active");
  });
});
