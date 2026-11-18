import { describe, expect, it } from "vitest";
import { auditContextFromHtml } from "./rubric/context";
import { auditTechnical } from "./technical";

describe("technical page checks", () => {
  it("honors the most specific robots rule and allow tie-break", () => {
    const html = "<html><head><link rel='canonical' href='https://example.test/public'><meta name='viewport' content='width=device-width'></head><body><script type='application/ld+json'>{}</script></body></html>";
    const context = auditContextFromHtml(html, {
      url: "https://example.test/public",
      robots_txt: "User-agent: *\nDisallow: /\nAllow: /public\nUser-agent: Googlebot\nDisallow: /private",
    });
    const robots = auditTechnical(context).find((finding) => finding.check === "robots_txt");
    expect(robots?.status).toBe("ok");
  });

  it("finds a Googlebot noindex rule and a non-success page status", () => {
    const context = auditContextFromHtml("<html><head><meta name='robots' content='noindex'></head></html>", {
      url: "https://example.test/private", status_code: 404, robots_txt: "User-agent: Googlebot\nDisallow: /private",
    });
    const findings = auditTechnical(context);
    expect(findings.find((finding) => finding.check === "robots_meta")?.status).toBe("warn");
    expect(findings.find((finding) => finding.check === "robots_txt")?.status).toBe("warn");
    expect(findings.find((finding) => finding.check === "http_status")?.status).toBe("warn");
  });
});
