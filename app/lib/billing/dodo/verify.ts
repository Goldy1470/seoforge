import { createHmac, timingSafeEqual } from "node:crypto";

export type DodoWebhookHeaders = {
  webhookId: string;
  webhookTimestamp: string;
  webhookSignature: string;
};

const MAX_SKEW_SEC = 5 * 60;

function signingKey(secret: string): Buffer {
  const raw = secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret;
  return Buffer.from(raw, "base64");
}

function parseSignatures(header: string): string[] {
  return header
    .split(/\s+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .flatMap((part) => {
      const [ver, sig] = part.split(",", 2);
      return ver === "v1" && sig ? [sig] : [];
    });
}

function expectedSignature(key: Buffer, signedContent: string): string {
  return createHmac("sha256", key).update(signedContent).digest("base64");
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

export function verifyDodoWebhook(
  rawBody: string,
  headers: DodoWebhookHeaders,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
): { ok: true } | { ok: false; reason: string } {
  if (!secret) return { ok: false, reason: "missing_secret" };
  const ts = Number(headers.webhookTimestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > MAX_SKEW_SEC) {
    return { ok: false, reason: "timestamp" };
  }
  const signed = `${headers.webhookId}.${headers.webhookTimestamp}.${rawBody}`;
  const key = signingKey(secret);
  const expected = expectedSignature(key, signed);
  const candidates = parseSignatures(headers.webhookSignature);
  if (!candidates.some((c) => safeEqual(c, expected))) {
    return { ok: false, reason: "signature" };
  }
  return { ok: true };
}

/** Test helper — build Standard Webhooks v1 signature header. */
export function signTestWebhook(
  rawBody: string,
  secret: string,
  id = "msg_test",
  timestamp = String(Math.floor(Date.now() / 1000)),
): DodoWebhookHeaders {
  const key = signingKey(secret);
  const signed = `${id}.${timestamp}.${rawBody}`;
  const sig = expectedSignature(key, signed);
  return {
    webhookId: id,
    webhookTimestamp: timestamp,
    webhookSignature: `v1,${sig}`,
  };
}
