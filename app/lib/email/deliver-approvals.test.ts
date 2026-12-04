import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { deliverApprovalBatch } from "./deliver-approvals";
import { verifyEmailActionToken } from "./action-token";

function fakeDb(notificationPreference: Record<string, boolean> | null = null) {
  let payload: Record<string, unknown> = {};
  const db = { from(table: string) {
    if (table === "agent_runs") return {
      select: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { payload }, error: null }) }) }) }) }),
      update: (value: { payload: Record<string, unknown> }) => ({ eq: () => ({ eq: () => ({ eq: async () => { payload = value.payload; return { error: null }; } }) }) }),
    };
    return { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: notificationPreference, error: null }) }) }) }) };
  } };
  return { client: db as unknown as SupabaseClient, read: () => payload };
}

const SECRET = "test-secret-that-is-at-least-32-chars";

describe("approval email delivery", () => {
  it("batches drafts into one email per admin, signs expiring action links, and is idempotent", async () => {
    const fake = fakeDb(); const send = vi.fn(async () => ({ id: "mail" }));
    const input = { orgId: "org", siteId: "site", runId: "run", siteName: "Example", drafts: [
      { approvalId: "approval-1", title: "Title A", reason: "Reason A" }, { approvalId: "approval-2", title: "Title B", reason: "Reason B" },
    ] };
    const deps = { db: fake.client, mailer: { send }, admins: async () => [{ userId: "user", email: "owner@example.com" }], appUrl: "https://rankra.example", signingSecret: SECRET, now: () => new Date("2026-11-27T00:00:00Z") };
    expect(await deliverApprovalBatch(input, deps)).toMatchObject({ status: "sent", recipients: 1 });
    expect(send).toHaveBeenCalledTimes(1);
    const email = send.mock.calls[0]?.[0];
    expect(email.text).toContain("Title B");
    const token = new URL(email.html.match(/href="([^"]+token=[^"]+)/)?.[1] ?? "").searchParams.get("token");
    expect(token && verifyEmailActionToken(token, SECRET, Date.parse("2026-11-27T01:00:00Z"))).toMatchObject({ orgId: "org", action: "approve", targetId: "approval-1" });
    expect(fake.read().approvalEmailDelivery).toMatchObject({ status: "sent", sentUserIds: ["user"] });
    expect(await deliverApprovalBatch(input, deps)).toEqual({ status: "already_sent" });
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("still emails the owner without one-click links when the signing secret is missing", async () => {
    const fake = fakeDb(); const send = vi.fn(async () => ({ id: "mail" }));
    const result = await deliverApprovalBatch({ orgId: "org", siteId: "site", runId: "run", siteName: "Example", drafts: [
      { approvalId: "approval-1", title: "Page title on /cakes", reason: "Shorter and clearer." },
    ] }, { db: fake.client, mailer: { send }, admins: async () => [{ userId: "user", email: "owner@example.com" }],
      appUrl: "https://rankra.example", signingSecret: "" });
    expect(result).toMatchObject({ status: "sent", recipients: 1, links: false });
    const email = send.mock.calls[0]?.[0] as unknown as { html: string; text: string; subject: string };
    expect(email.html).not.toContain("token=");
    expect(email.html).not.toContain('href=""');
    expect(email.text).toContain("https://rankra.example/approvals");
    expect(email.subject).toBe("1 change needs your OK on Example");
  });
  it("respects an admin's approval-email opt-out", async () => {
    const fake = fakeDb({ weekly_report_enabled: true, approval_email_enabled: false });
    const send = vi.fn(async () => ({ id: "mail" }));
    const result = await deliverApprovalBatch({ orgId: "org", siteId: "site", runId: "run", siteName: "Example", drafts: [
      { approvalId: "approval-1", title: "Title", reason: "Reason" },
    ] }, { db: fake.client, mailer: { send }, admins: async () => [{ userId: "user", email: "owner@example.com" }],
      appUrl: "https://rankra.example", signingSecret: "secret" });
    expect(result).toMatchObject({ status: "skipped", recipients: 0 });
    expect(send).not.toHaveBeenCalled();
  });
  it("sends nothing when the run produced no drafts", async () => {
    const fake = fakeDb(); const admins = vi.fn();
    expect(await deliverApprovalBatch({ orgId: "org", siteId: "site", runId: "run", siteName: "Example", drafts: [] }, {
      db: fake.client, mailer: null, admins, appUrl: "https://rankra.example", signingSecret: "secret",
    })).toEqual({ status: "skipped" });
    expect(admins).not.toHaveBeenCalled();
  });
});
