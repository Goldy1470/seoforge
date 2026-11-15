import { describe, it, expect } from "vitest";
import { buildReportMode } from "./build";

const SAMPLE = `<!DOCTYPE html><html><head><title>Short</title></head><body><p>hello</p></body></html>`;

describe("report mode", () => {
  it("builds bundle files", () => {
    const r = buildReportMode({
      url: "https://example.com/",
      html: SAMPLE,
    });
    expect(r.bundle["REPORT.md"]).toContain("Rankra report mode");
    expect(r.bundle["robots.txt"]).toContain("User-agent");
    expect(r.bundle["llms.txt"]).toContain("example.com");
  });

  it("flags squarespace as report-first", () => {
    const html = `${SAMPLE}<!-- squarespace.com -->`;
    const r = buildReportMode({ url: "https://demo.squarespace.com/", html });
    expect(r.platform).toBe("squarespace");
    expect(r.agentAvailable).toBe(false);
  });
});
