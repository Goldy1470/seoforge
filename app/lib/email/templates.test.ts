import { describe, it, expect } from "vitest";
import { weeklyReportEmail, approvalRequestEmail, alertEmail } from "./templates";
import { createFakeMailer } from "./send";

describe("email templates", () => {
  it("weekly report includes body", () => {
    const m = weeklyReportEmail("a@b.com", "line1");
    expect(m.subject.toLowerCase()).toContain("weekly");
    expect(m.text).toContain("line1");
  });
  it("fake mailer records send", async () => {
    const mailer = createFakeMailer();
    await mailer.send(approvalRequestEmail("u@x.com", "Title", "Because"));
    expect(mailer.sent).toHaveLength(1);
  });
  it("uses the site name, text parts, and preferences link for all email types", () => {
    const prefs = "https://rankra.example/notifications";
    const weekly = weeklyReportEmail("a@b.com", "weekly body", "https://rankra.example/reports", { siteName: "Example", preferencesUrl: prefs, feedbackUrl: "https://rankra.example/feedback" });
    const approvals = approvalRequestEmail("a@b.com", "Title", "Reason", undefined, { siteName: "Example", preferencesUrl: prefs, items: [{ title: "Title", reason: "Reason", approve: "https://rankra.example/a", reject: "https://rankra.example/r" }] });
    const alert = alertEmail("a@b.com", "Site is unavailable", { siteName: "Example", preferencesUrl: prefs });
    for (const email of [weekly, approvals, alert]) {
      expect(email.subject).toContain("Example"); expect(email.text).toContain(prefs);
      expect(email.html).toContain(prefs); expect(email.text.length).toBeGreaterThan(0);
    }
    expect(weekly.text).toContain("value=yes"); expect(weekly.text).toContain("value=no");
    expect(approvals.text).toContain("Approve:"); expect(approvals.text).toContain("Reject:");
  });
});
