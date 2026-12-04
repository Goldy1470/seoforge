import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const PAIRING_TTL_MS = 15 * 60 * 1000;
export const REQUEST_MAX_SKEW_SECONDS = 300;

export function normalizeSiteUrl(input: string): string {
  const parsed = new URL(input);
  if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error("Enter a valid public site URL");
  }
  return `${parsed.protocol}//${parsed.host}`.replace(/\/$/, "");
}

export function pairingCodeHash(code: string): string {
  return createHash("sha256").update(code.trim()).digest("hex");
}

export function newPairingCode(): string {
  return randomBytes(18).toString("base64url").toUpperCase();
}

export function isPairingCodeRedeemable(state: { expiresAt: string | number | Date; consumedAt?: string | number | Date | null }, now = Date.now()): boolean {
  return !state.consumedAt && new Date(state.expiresAt).getTime() > now;
}

export function onboardingResumeStep(state: { step?: unknown; siteStatus?: string }): number {
  if (state.step === "complete" || state.step === "baseline") return 5;
  if (state.step === "business") return 4;
  if (state.step === "guardrails") return 3;
  if (state.step === "google") return 2;
  return state.siteStatus === "active" ? 2 : 1;
}

export function signSiteRequest(secret: string, timestamp: number, nonce: string, method: string, path: string, body: string) {
  const bodyHash = createHash("sha256").update(body).digest("hex");
  return createHmac("sha256", secret)
    .update([String(timestamp), nonce, method.toUpperCase(), path, bodyHash].join("\n"))
    .digest("hex");
}

export function verifySiteRequest(args: {
  secret: string; timestamp: string; nonce: string; method: string; path: string; body: string; signature: string; now?: number;
}): boolean {
  const timestamp = Number(args.timestamp);
  const now = args.now ?? Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(timestamp) || Math.abs(now - timestamp) > REQUEST_MAX_SKEW_SECONDS) return false;
  if (!/^[a-f0-9]{16,128}$/i.test(args.nonce) || !/^[a-f0-9]{64}$/i.test(args.signature)) return false;
  const expected = signSiteRequest(args.secret, timestamp, args.nonce, args.method, args.path, args.body);
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(args.signature, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function sameSiteOrigin(a: string, b: string): boolean {
  try {
    return new URL(normalizeSiteUrl(a)).host.toLowerCase() === new URL(normalizeSiteUrl(b)).host.toLowerCase();
  } catch {
    return false;
  }
}