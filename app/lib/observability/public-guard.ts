import { createHmac, createHash, randomUUID } from "node:crypto";
import { createServiceClient } from "@/lib/db/client";
import { logApplicationError, requestIdFrom } from "@/lib/observability/logger";
import { fetchPageForAudit, type FetchedPage } from "@/lib/report/fetch-page";

const WINDOW_SECONDS = 60;
const CACHE_SECONDS = 600;
const MAX_CONCURRENT_FETCHES = 20;
const MAX_REQUESTS_PER_IP = 10;
const MAX_GLOBAL_REQUESTS = 300;
const LEASE_SECONDS = 30;

export class PublicGuardError extends Error {
  constructor(readonly status: number, message: string, readonly retryAfterSeconds?: number) { super(message); }
}

type Window = { startsAt: number; count: number };
const localCache = new Map<string, { page: FetchedPage; expiresAt: number }>();
const localLeases = new Set<string>();

function getClientAddress(request: Request): string {
  return request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim()
    || request.headers.get("x-real-ip")?.trim()
    || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || "unknown";
}

function addressKey(address: string): string {
  const secret = process.env.PUBLIC_RATE_LIMIT_SALT ?? "rankra-local-rate-limit";
  return createHmac("sha256", secret).update(address).digest("hex");
}

export function createMemoryRequestLimiter() {
  const windows = new Map<string, Window>();
  return (ipKey: string, now: number): number | null => {
    const startsAt = Math.floor(now / (WINDOW_SECONDS * 1000)) * WINDOW_SECONDS * 1000;
    let retryAfter = 0;
    for (const [key, limit] of [["global", MAX_GLOBAL_REQUESTS], [`ip:${ipKey}`, MAX_REQUESTS_PER_IP]] as const) {
      const current = windows.get(key);
      const next = current?.startsAt === startsAt ? { startsAt, count: current.count + 1 } : { startsAt, count: 1 };
      windows.set(key, next);
      if (next.count > limit) retryAfter = Math.max(retryAfter, Math.ceil((startsAt + WINDOW_SECONDS * 1000 - now) / 1000));
    }
    return retryAfter ? Math.max(1, retryAfter) : null;
  };
}

const localRateLimit = createMemoryRequestLimiter();
export async function admitPublicRequest(request: Request, requestId?: string): Promise<void> {
  const ipKey = addressKey(getClientAddress(request));
  const db = createServiceClient();
  if (!db) {
    if (process.env.NODE_ENV === "production") throw new PublicGuardError(503, "Public service temporarily unavailable.");
    const retry = localRateLimit(ipKey, Date.now());
    if (retry) throw new PublicGuardError(429, "Too many requests. Try again shortly.", retry);
    return;
  }
  const { data, error } = await db.rpc("rate_limit_public_request", {
    p_ip_key: ipKey,
    p_now: new Date().toISOString(),
    p_window_seconds: WINDOW_SECONDS,
    p_ip_limit: MAX_REQUESTS_PER_IP,
    p_global_limit: MAX_GLOBAL_REQUESTS,
  });
  if (error) {
    logApplicationError(error, { requestId, route: "public-rate-limit" });
    throw new PublicGuardError(503, "Public service temporarily unavailable.");
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.allowed) throw new PublicGuardError(429, "Too many requests. Try again shortly.", Number(row?.retry_after_seconds) || WINDOW_SECONDS);
}

function normalizedUrl(rawUrl: string): URL {
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`); }
  catch { throw new PublicGuardError(400, "That doesn’t look like a website address."); }
  url.hash = "";
  return url;
}

function cachedPage(value: unknown): FetchedPage | null {
  if (!value || typeof value !== "object") return null;
  const page = value as Partial<FetchedPage>;
  if (typeof page.url !== "string" || typeof page.html !== "string" || !page.headers || typeof page.headers !== "object") return null;
  return { url: page.url, html: page.html, headers: page.headers as Record<string, string> };
}

export async function fetchPublicPage(request: Request, rawUrl: string, requestId?: string): Promise<FetchedPage> {
  const url = normalizedUrl(rawUrl);
  const urlHash = createHash("sha256").update(url.toString()).digest("hex");
  const db = createServiceClient();
  if (!db) {
    if (process.env.NODE_ENV === "production") throw new PublicGuardError(503, "Public service temporarily unavailable.");
    const now = Date.now();
    const cached = localCache.get(urlHash);
    if (cached && cached.expiresAt > now) return cached.page;
    if (localLeases.size >= MAX_CONCURRENT_FETCHES) throw new PublicGuardError(503, "The audit service is busy. Try again shortly.", 5);
    const lease = randomUUID();
    localLeases.add(lease);
    try {
      const page = await fetchPageForAudit(url.toString());
      localCache.set(urlHash, { page, expiresAt: Date.now() + CACHE_SECONDS * 1000 });
      return page;
    } finally { localLeases.delete(lease); }
  }

  const leaseId = randomUUID();
  const { data, error } = await db.rpc("acquire_public_fetch", {
    p_url_hash: urlHash,
    p_lease_id: leaseId,
    p_now: new Date().toISOString(),
    p_max_concurrent: MAX_CONCURRENT_FETCHES,
    p_lease_seconds: LEASE_SECONDS,
  });
  if (error) {
    logApplicationError(error, { requestId: requestId ?? requestIdFrom(request), route: "public-fetch-guard" });
    throw new PublicGuardError(503, "Public service temporarily unavailable.");
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (row?.cached_payload) {
    const page = cachedPage(row.cached_payload);
    if (page) return page;
  }
  if (!row?.allowed || !row.lease_id) throw new PublicGuardError(503, "The audit service is busy. Try again shortly.", 5);
  let page: FetchedPage | null = null;
  try {
    page = await fetchPageForAudit(url.toString());
    return page;
  } finally {
    const { error: finishError } = await db.rpc("finish_public_fetch", {
      p_lease_id: row.lease_id,
      p_url_hash: urlHash,
      p_payload: page,
      p_now: new Date().toISOString(),
      p_cache_seconds: CACHE_SECONDS,
    });
    if (finishError) logApplicationError(finishError, { route: "public-fetch-release" });
  }
}

export async function readPublicJson(request: Request, maxBytes = 512 * 1024): Promise<Record<string, unknown> | null> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > maxBytes) throw new PublicGuardError(413, "Request body is too large.");
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > maxBytes) throw new PublicGuardError(413, "Request body is too large.");
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch { return null; }
}
