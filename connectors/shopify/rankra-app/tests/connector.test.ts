import { describe, it, expect } from "vitest";
import { signPayload, verifyPayload } from "../src/signing";
import { handleInvoke } from "../src/handlers";
import { FakeShopifyAdmin } from "../src/fake-admin";
import { Journal } from "../src/journal";
import { processInvoke } from "../src/invoke";

describe("shopify signing", () => {
  it("round-trips HMAC", () => {
    const body = JSON.stringify({ operation: "health" });
    const sig = signPayload("secret", 1_700_000_000, "nonce", "POST", "/api/rankra/invoke", body);
    expect(verifyPayload("secret", 1_700_000_000, "nonce", "POST", "/api/rankra/invoke", body, sig, 1_700_000_000)).toBe(true);
  });
});

describe("shopify handlers", () => {
  const deps = () => ({
    admin: new FakeShopifyAdmin(),
    journal: new Journal(),
    shopDomain: "demo.myshopify.com",
  });

  it("sets product seo with journal", () => {
    const res = handleInvoke(
      "set_seo",
      { id: "gid://shopify/Product/1", fields: { title: "New title" } },
      deps(),
    );
    expect(res.status).toBe("applied");
  });

  it("skips json-ld with documented reason", () => {
    const res = handleInvoke("set_schema", { jsonLd: "{}" }, deps());
    expect(res.status).toBe("skipped");
  });

  it("redirects are draft", () => {
    const res = handleInvoke("set_redirect", { from: "/old", to: "/new" }, deps());
    expect(res.status).toBe("draft");
  });
});

describe("invoke pipeline", () => {
  it("rejects bad signature", () => {
    const deps = {
      admin: new FakeShopifyAdmin(),
      journal: new Journal(),
      shopDomain: "demo.myshopify.com",
    };
    const body = JSON.stringify({ operation: "health" });
    const out = processInvoke({
      secret: "s",
      path: "/api/rankra/invoke",
      method: "POST",
      headers: { "x-rankra-timestamp": "1", "x-rankra-nonce": "n", "x-rankra-signature": "bad" },
      body,
      deps,
    });
    expect(out.status).toBe(401);
  });
});
