import { createHmac, createHash } from "node:crypto";

const MAX_SKEW_SECONDS = 300;

export function signPayload(
  secret: string,
  timestamp: number,
  nonce: string,
  method: string,
  path: string,
  body: string,
): string {
  const bodyHash = createHash("sha256").update(body).digest("hex");
  const payload = [String(timestamp), nonce, method.toUpperCase(), path, bodyHash].join("\n");
  return createHmac("sha256", secret).update(payload).digest("hex");
}

export function verifyPayload(
  secret: string,
  timestamp: number,
  nonce: string,
  method: string,
  path: string,
  body: string,
  signature: string,
  nowSec = Math.floor(Date.now() / 1000),
): boolean {
  if (Math.abs(nowSec - timestamp) > MAX_SKEW_SECONDS) return false;
  if (!nonce || nonce.length > 128) return false;
  const expected = signPayload(secret, timestamp, nonce, method, path, body);
  return expected === signature.toLowerCase();
}
