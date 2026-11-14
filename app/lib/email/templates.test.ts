import { describe, it, expect } from "vitest";
import { weeklyReportEmail, approvalRequestEmail } from "./templates";
import { createFakeMailer } from "./send";

describe("email templates", () => {
  it("weekly report includes body", () => {
    const m = weeklyReportEmail("a@b.com", "line1");
    expect(m.subject).toContain("weekly");
    expect(m.text).toContain("line1");
  });
  it("fake mailer records send", async () => {
    const mailer = createFakeMailer();
    await mailer.send(approvalRequestEmail("u@x.com", "Title", "Because"));
    expect(mailer.sent).toHaveLength(1);
  });
});
