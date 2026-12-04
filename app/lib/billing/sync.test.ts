import { describe, it, expect } from "vitest";
import { applyDodoWebhookEvent } from "./sync";
import { createMemorySubscriptionStore } from "./subscriptions";

describe("dodo webhook sync", () => {
  it("upserts subscription for org metadata", async () => {
    const store = createMemorySubscriptionStore();
    await applyDodoWebhookEvent(store, {
      type: "subscription.active",
      data: { metadata: { org_id: "org_1", plan_id: "growth" }, subscription_id: "sub_1", status: "active" },
    }, "evt_1");
    const row = await store.get("org_1");
    expect(row?.planId).toBe("growth");
    expect(row?.status).toBe("active");
  });

  it("ignores webhook replays by event id", async () => {
    const store = createMemorySubscriptionStore();
    const event = { type: "subscription.active", data: { metadata: { org_id: "org_1", plan_id: "growth" }, subscription_id: "sub_1" } };
    const first = await applyDodoWebhookEvent(store, event, "evt_replay");
    const replay = await applyDodoWebhookEvent(store, event, "evt_replay");
    expect(first.applied).toBe(true);
    expect(replay).toMatchObject({ applied: false, reason: "duplicate_event" });
  });

  it("maps past-due and cancelled subscriptions", async () => {
    const store = createMemorySubscriptionStore();
    await applyDodoWebhookEvent(store, { type: "subscription.past_due", data: { metadata: { org_id: "org_1" } } }, "evt_due");
    expect((await store.get("org_1"))?.status).toBe("past_due");
    await applyDodoWebhookEvent(store, { type: "subscription.cancelled", data: { metadata: { org_id: "org_1" } } }, "evt_cancel");
    expect((await store.get("org_1"))?.status).toBe("cancelled");
  });
});
