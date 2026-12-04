import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getNotificationPreference } from "./preferences";

function clientFor(data: unknown) {
  const db = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data, error: null }) }) }) }) }) };
  return db as unknown as SupabaseClient;
}
describe("per-user organization notification preferences", () => {
  it("defaults reports and approval emails on, and honors stored opt-outs", async () => {
    expect(await getNotificationPreference(clientFor(null), "org_1", "user_1")).toEqual({ weekly_report_enabled: true, approval_email_enabled: true });
    expect(await getNotificationPreference(clientFor({ weekly_report_enabled: false, approval_email_enabled: true }), "org_1", "user_1"))
      .toEqual({ weekly_report_enabled: false, approval_email_enabled: true });
  });
});
