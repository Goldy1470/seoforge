import { describe, it, expect } from "vitest";
import { signPayload, verifyPayload } from "../src/signing";
import { handleInvoke } from "../src/handlers";
import { FakeWixAdmin } from "../src/fake-wix";
import { Journal } from "../src/journal";
import { processInvoke } from "../src/invoke";

const deps = () => ({ admin: new FakeWixAdmin(), journal: new Journal(), siteId: "wix_site_1" });

describe("wix invoke", () => {
  it("sets product seo", () => {
    const r = handleInvoke(
      "set_seo",
      { itemType: "PRODUCT", id: "prod_1", fields: { title: "New mug" } },
      deps(),
    );
    expect(r.status).toBe("applied");
  });

  it("skips llms with report hint", () => {
    const r = handleInvoke("set_llms", {}, deps());
    expect(r.status).toBe("skipped");
    expect(r.reportMode).toBeTruthy();
  });

  it("skips redirects", () => {
    expect(handleInvoke("set_redirect", { from: "/a", to: "/b" }, deps()).status).toBe("skipped");
  });
});

describe("wix signing", () => {
  it("verifies", () => {
    const body = JSON.stringify({ operation: "health" });
    const sig = signPayload("k", 1_700_000_000, "n", "POST", "/api/rankra/invoke", body);
    expect(verifyPayload("k", 1_700_000_000, "n", "POST", "/api/rankra/invoke", body, sig, 1_700_000_000)).toBe(
      true,
    );
  });

  it("401", () => {
    const d = deps();
    const body = JSON.stringify({ operation: "health" });
    const out = processInvoke({
      secret: "k",
      path: "/api/rankra/invoke",
      method: "POST",
      headers: { "x-rankra-timestamp": "1", "x-rankra-nonce": "n", "x-rankra-signature": "bad" },
      body,
      deps: d,
    });
    expect(out.status).toBe(401);
  });
});
