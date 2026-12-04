import { describe, expect, it } from "vitest";
import { createEmailActionToken, verifyEmailActionToken } from "./action-token";
const claims = { orgId: "o1", siteId: "s1", action: "approve" as const, targetId: "a1", iat: 1_000, exp: 2_000 };
describe("email action token", () => {
  it("verifies a signed token and rejects tampering", () => {
    const token = createEmailActionToken(claims, "secret");
    expect(verifyEmailActionToken(token, "secret", 1_500_000)).toMatchObject(claims);
    expect(verifyEmailActionToken(`${token.slice(0, -1)}x`, "secret", 1_500_000)).toBeNull();
  });
  it("rejects expired tokens", () => {
    expect(verifyEmailActionToken(createEmailActionToken(claims, "secret"), "secret", 2_000_000)).toBeNull();
  });
});
