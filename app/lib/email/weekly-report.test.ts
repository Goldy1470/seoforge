import { describe, expect, it } from "vitest";
import { buildWeeklyReportSnapshot } from "./weekly-report";
describe("weekly report snapshot", () => {
  it("summarizes changes, matured movement, approvals and alerts", () => {
    const report = buildWeeklyReportSnapshot({ siteName: "Shop", changes: [{ field: "title", targetUrl: "https://shop.test", status: "applied" }], matured: [{ metric: "clicks", verdict: "improved" }], pending: [{ title: "Review title", url: "/approvals" }], alerts: [{ message: "Down", severity: "high" }], gscConnected: true });
    expect(report.text).toContain("movement, not proof Rankra caused it");
    expect(report.text).toContain("Review title"); expect(report.html).toContain("<h1>");
  });
  it("reports nothing to do and missing Search Console plainly", () => {
    const report = buildWeeklyReportSnapshot({ siteName: "Site", changes: [], matured: [], pending: [], alerts: [], gscConnected: false });
    expect(report.text).toContain("No site changes"); expect(report.text).toContain("Search Console is not connected"); expect(report.text).toContain("Nothing needs your approval");
  });
});
