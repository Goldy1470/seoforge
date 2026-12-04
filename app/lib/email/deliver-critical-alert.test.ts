import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { deliverCriticalAlert } from "./deliver-critical-alert";

describe("critical alert delivery", () => {
  it("sends to admins despite their notification opt-outs and records delivery", async () => {
    let payload: Record<string, unknown> = {};
    const db = { from: () => ({
      select: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { payload }, error: null }) }) }) }) }),
      update: (patch: { payload: Record<string, unknown> }) => ({ eq: () => ({ eq: () => ({ eq: async () => { payload = patch.payload; return { error: null }; } }) }) }),
    }) } as unknown as SupabaseClient;
    const send = vi.fn(async () => ({ id: "email-1" }));
    const result = await deliverCriticalAlert({ orgId: "org", siteId: "site", alertId: "alert", siteName: "Example", message: "The site is down." }, {
      db, mailer: { send }, recipients: async () => ["owner@example.com"], appUrl: "https://rankra.example", now: () => new Date("2026-11-28T00:00:00Z"),
    });
    expect(result).toMatchObject({ status: "sent", recipients: 1 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]?.[0].subject).toContain("Example");
    expect(send.mock.calls[0]?.[0].text).toContain("/notifications");
    expect(payload).toMatchObject({ emailStatus: "sent", emailSentAt: "2026-11-28T00:00:00.000Z", emailRecipients: 1 });
    expect(await deliverCriticalAlert({ orgId: "org", siteId: "site", alertId: "alert", siteName: "Example", message: "The site is down." }, {
      db, mailer: { send }, recipients: async () => ["owner@example.com"], appUrl: "https://rankra.example",
    })).toMatchObject({ status: "already_sent" });
    expect(send).toHaveBeenCalledTimes(1);
  });
});
