import { describe, expect, it } from "vitest";
import { deliverWeeklyReport, type ReportRecord } from "./deliver-weekly";
import { weeklyReportRecipients } from "./recipients";
import { createFakeMailer } from "./send";
import type { Mailer } from "./types";

const snapshot = { title: "Weekly report for Juniper", text: "Weekly report body", html: "<main>body</main>", generatedAt: "2026-11-23T06:00:00.000Z" };

function reportsStore(initial: ReportRecord | null) {
  let row = initial;
  return {
    get row() {
      return row;
    },
    async get() {
      return row;
    },
    async update(_org: string, _id: string, patch: { payload: Record<string, unknown> }) {
      if (row) row = { ...row, payload: patch.payload };
      return row;
    },
  };
}

const base = { orgId: "org_1", reportId: "rep_1", snapshot };
const deps = (over: Partial<Parameters<typeof deliverWeeklyReport>[1]> = {}) => ({
  reports: reportsStore({ id: "rep_1", payload: { title: snapshot.title } }),
  mailer: createFakeMailer() as Mailer,
  recipients: async () => ["owner@example.com"],
  appUrl: "https://app.example.com",
  now: () => new Date("2026-11-23T06:05:00.000Z"),
  ...over,
});

describe("deliverWeeklyReport", () => {
  it("emails each admin once and records it on the report", async () => {
    const mailer = createFakeMailer();
    const d = deps({ mailer, recipients: async () => ["a@example.com", "b@example.com"] });
    const result = await deliverWeeklyReport(base, d);
    expect(result).toEqual({ status: "sent", recipients: 2 });
    expect(mailer.sent.map((m) => m.to)).toEqual(["a@example.com", "b@example.com"]);
    expect(mailer.sent[0]!.subject).toBe(snapshot.title);
    expect(mailer.sent[0]!.text).toContain("https://app.example.com/reports");
    expect(d.reports.row!.payload).toMatchObject({ emailStatus: "sent", emailedAt: "2026-11-23T06:05:00.000Z", emailRecipients: 2 });
  });

  it("does not send twice when the run retries", async () => {
    const mailer = createFakeMailer();
    const d = deps({ mailer });
    await deliverWeeklyReport(base, d);
    const second = await deliverWeeklyReport(base, d);
    expect(second).toEqual({ status: "already_sent" });
    expect(mailer.sent).toHaveLength(1);
  });

  it("records a skip when email isn't configured", async () => {
    const d = deps({ mailer: null });
    expect(await deliverWeeklyReport(base, d)).toEqual({ status: "skipped", reason: "email_not_configured" });
    expect(d.reports.row!.payload.emailStatus).toBe("email_not_configured");
  });

  it("records a skip when the org has no admin email", async () => {
    const d = deps({ recipients: async () => [] });
    expect(await deliverWeeklyReport(base, d)).toEqual({ status: "skipped", reason: "no_recipients" });
  });

  it("never throws when the mail provider fails, and allows a later retry", async () => {
    const failing: Mailer = { send: async () => { throw new Error("provider down"); } };
    const d = deps({ mailer: failing });
    expect(await deliverWeeklyReport(base, d)).toEqual({ status: "failed", reason: "provider down" });
    expect(d.reports.row!.payload).toMatchObject({ emailStatus: "failed", emailError: "provider down" });
    expect(d.reports.row!.payload.emailedAt).toBeUndefined();
  });

  it("marks a partial send when some addresses fail", async () => {
    let calls = 0;
    const flaky: Mailer = { send: async () => { calls += 1; if (calls === 1) throw new Error("bounced"); return { id: "ok" }; } };
    const d = deps({ mailer: flaky, recipients: async () => ["a@example.com", "b@example.com"] });
    expect(await deliverWeeklyReport(base, d)).toEqual({ status: "sent", recipients: 1 });
    expect(d.reports.row!.payload.emailStatus).toBe("partially_sent");
  });
});

describe("weeklyReportRecipients", () => {
  it("returns admin emails only, deduplicated and lowercased", async () => {
    const reader = {
      organizations: {
        getOrganizationMembershipList: async () => ({
          data: [
            { role: "org:admin", publicUserData: { identifier: "Owner@Example.com" } },
            { role: "org:member", publicUserData: { identifier: "member@example.com" } },
            { role: "org:admin", publicUserData: { identifier: "owner@example.com" } },
            { role: "org:admin", publicUserData: { identifier: "not-an-email" } },
          ],
        }),
      },
    };
    expect(await weeklyReportRecipients("org_1", reader)).toEqual(["owner@example.com"]);
  });
});
