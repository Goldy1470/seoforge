import { describe, it, expect } from "vitest";
import { signPayload, verifyPayload } from "../src/signing";
import { handleInvoke } from "../src/handlers";
import { FakeWebflowAdmin } from "../src/fake-webflow";
import { Journal } from "../src/journal";
import { processInvoke } from "../src/invoke";

const deps = () => ({ admin: new FakeWebflowAdmin(), journal: new Journal(), siteId: "site_1" });

describe("webflow signing", () => {
  it("verifies v1", () => {
    const body = JSON.stringify({ operation: "health" });
    const sig = signPayload("s", 1_700_000_000, "n", "POST", "/api/rankra/invoke", body);
    expect(verifyPayload("s", 1_700_000_000, "n", "POST", "/api/rankra/invoke", body, sig, 1_700_000_000)).toBe(true);
  });
});

describe("webflow handlers", () => {
  it("updates page seo", () => {
    const r = handleInvoke("set_seo", { id: "page_home", fields: { title: "New" } }, deps());
    expect(r.status).toBe("applied");
  });

  it("writes schema via custom code slot", () => {
    const r = handleInvoke("set_schema", { id: "page_home", jsonLd: "{}" }, deps());
    expect(r.status).toBe("applied");
  });

  it("skips robots.txt", () => {
    expect(handleInvoke("set_robots", {}, deps()).status).toBe("skipped");
  });
});

describe("invoke auth", () => {
  it("401 on bad sig", () => {
    const d = deps();
    const body = JSON.stringify({ operation: "health" });
    const out = processInvoke({
      secret: "s",
      path: "/api/rankra/invoke",
      method: "POST",
      headers: { "x-rankra-timestamp": "1", "x-rankra-nonce": "n", "x-rankra-signature": "x" },
      body,
      deps: d,
    });
    expect(out.status).toBe(401);
  });
});
