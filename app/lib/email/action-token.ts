import { createHmac, timingSafeEqual } from "node:crypto";

export type EmailAction = "approve" | "reject" | "undo";
export type EmailActionClaims = { orgId: string; siteId: string; action: EmailAction; targetId: string; iat: number; exp: number };
const encode = (value: string) => Buffer.from(value).toString("base64url");
const sign = (value: string, secret: string) => createHmac("sha256", secret).update(value).digest("base64url");

export function createEmailActionToken(claims: EmailActionClaims, secret: string): string {
  if (!secret) throw new Error("Email action signing secret is required");
  if (claims.exp <= claims.iat || claims.exp - claims.iat > 7 * 24 * 60 * 60) throw new Error("Email action links must expire within seven days");
  const body = encode(JSON.stringify(claims));
  return `${body}.${sign(body, secret)}`;
}

export function verifyEmailActionToken(token: string, secret: string, now = Date.now()): EmailActionClaims | null {
  try {
    const [body, signature, extra] = token.split(".");
    if (!body || !signature || extra) return null;
    const expected = Buffer.from(sign(body, secret));
    const actual = Buffer.from(signature);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
    const claims = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as EmailActionClaims;
    if (!claims.orgId || !claims.siteId || !claims.targetId || !["approve", "reject", "undo"].includes(claims.action)) return null;
    if (!Number.isFinite(claims.iat) || !Number.isFinite(claims.exp) || claims.exp <= Math.floor(now / 1000)) return null;
    if (claims.iat > Math.floor(now / 1000) + 60 || claims.exp - claims.iat > 7 * 24 * 60 * 60) return null;
    return claims;
  } catch { return null; }
}
