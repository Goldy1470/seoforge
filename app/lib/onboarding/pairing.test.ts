import { describe, expect, it } from "vitest";
import {
  isPairingCodeRedeemable,
  normalizeSiteUrl,
  onboardingResumeStep,
  pairingCodeHash,
  signSiteRequest,
  verifySiteRequest,
} from "./pairing";

describe("onboarding pairing", () => {
  it("hashes codes and expires them at 15 minutes without making a consumed code reusable", () => {
    const code = "PAIRING-CODE-ONE-TIME";
    expect(pairingCodeHash(code)).toBe(pairingCodeHash(` ${code} `));
    const created = 1_800_000_000_000;
    expect(isPairingCodeRedeemable({ expiresAt: created + 15 * 60_000 }, created + 14 * 60_000)).toBe(true);
    expect(isPairingCodeRedeemable({ expiresAt: created + 15 * 60_000 }, created + 15 * 60_000)).toBe(false);
    expect(isPairingCodeRedeemable({ expiresAt: created + 15 * 60_000, consumedAt: created + 1000 }, created + 2000)).toBe(false);
  });

  it("normalizes site origins and resumes the last saved step", () => {
    expect(normalizeSiteUrl("https://example.test/blog/page?q=1")).toBe("https://example.test");
    expect(onboardingResumeStep({ step: "business", siteStatus: "active" })).toBe(4);
    expect(onboardingResumeStep({ step: "baseline", siteStatus: "active" })).toBe(5);
    expect(onboardingResumeStep({ step: "guardrails", siteStatus: "pending" })).toBe(3);
    expect(onboardingResumeStep({ step: "google", siteStatus: "pending" })).toBe(2);
    expect(onboardingResumeStep({ siteStatus: "active" })).toBe(2);
  });

  it("verifies timestamped signatures and rejects tampering, replay-shaped nonces, and stale requests", () => {
    const args = { secret: "test-secret", timestamp: "1800000000", nonce: "a".repeat(32), method: "POST",
      path: "/api/onboarding/disconnect", body: '{"site_id":"site"}', signature: "", now: 1_800_000_000 };
    args.signature = signSiteRequest(args.secret, Number(args.timestamp), args.nonce, args.method, args.path, args.body);
    expect(verifySiteRequest(args)).toBe(true);
    expect(verifySiteRequest({ ...args, body: "{}" })).toBe(false);
    expect(verifySiteRequest({ ...args, nonce: "short" })).toBe(false);
    expect(verifySiteRequest({ ...args, now: args.now + 301 })).toBe(false);
  });
});