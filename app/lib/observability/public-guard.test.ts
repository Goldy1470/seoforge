import { describe, expect, it, vi } from "vitest";
import { createMemoryRequestLimiter, readPublicJson } from "./public-guard";
import { logApplicationError, requestIdFrom } from "./logger";

describe("production hardening helpers", () => {
  it("enforces both per-IP and global public request windows", () => {
    const limiter = createMemoryRequestLimiter();
    const now = Date.parse("2026-11-26T00:00:00Z");
    for (let i = 0; i < 10; i += 1) expect(limiter("ip-a", now)).toBeNull();
    expect(limiter("ip-a", now)).toBeGreaterThan(0);
    const globalLimiter = createMemoryRequestLimiter();
    for (let i = 0; i < 300; i += 1) expect(globalLimiter(`ip-${i}`, now)).toBeNull();
    expect(globalLimiter("ip-last", now)).toBeGreaterThan(0);
  });

  it("rejects oversized request bodies before parsing", async () => {
    const req = new Request("https://rankra.test/api/report/audit", { method: "POST", body: JSON.stringify({ html: "x".repeat(100) }) });
    await expect(readPublicJson(req, 32)).rejects.toMatchObject({ status: 413 });
  });

  it("logs error classes and generated ids without error messages", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      logApplicationError(new Error("secret-token and full page contents"), { route: "/api/report/audit" });
      const line = String(errorSpy.mock.calls[0]?.[0]);
      expect(line).toContain("application_error");
      expect(line).toContain("requestId");
      expect(line).not.toContain("secret-token");
      expect(line).not.toContain("full page contents");
      const request = new Request("https://rankra.test", { headers: { "x-request-id": "caller-secret" } });
      expect(requestIdFrom(request)).not.toBe("caller-secret");
    } finally { errorSpy.mockRestore(); }
  });
});
