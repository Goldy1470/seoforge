import { describe, it, expect } from "vitest";
import { signTestWebhook, verifyDodoWebhook } from "./verify";

describe("dodo webhook verify", () => {
  const secret = "whsec_" + Buffer.from("rankra-test-signing-key-32bytes!!").toString("base64");

  it("accepts valid v1 signature", () => {
    const body = JSON.stringify({ type: "subscription.active", data: { status: "active" } });
    const h = signTestWebhook(body, secret);
    expect(verifyDodoWebhook(body, h, secret).ok).toBe(true);
  });

  it("rejects tampered body", () => {
    const body = JSON.stringify({ type: "subscription.active", data: {} });
    const h = signTestWebhook(body, secret);
    expect(verifyDodoWebhook(body + " ", h, secret)).toEqual({ ok: false, reason: "signature" });
  });
});
