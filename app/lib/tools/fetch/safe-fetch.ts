import { checkUrl, FetchError, isPublicAddress } from "../../core/safe-fetch/url-check";

export { FetchError };

export type ResolveHost = (hostname: string) => Promise<string[]>;

export type SafeFetchOptions = {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  accept?: string[] | null;
  fetch?: typeof fetch;
  resolveHost?: ResolveHost;
};

export type SafeFetchResult = {
  url: string;
  status: number;
  text: string;
  bodyBytes: number;
  headers: Record<string, string>;
};

const DEFAULT_MAX = 3 * 1024 * 1024;
const DEFAULT_REDIRECTS = 5;
const DEFAULT_TIMEOUT = 10_000;

async function defaultResolve(hostname: string): Promise<string[]> {
  const { lookup } = await import("node:dns/promises");
  const res = await lookup(hostname, { all: true, verbatim: true });
  return res.map((r) => r.address);
}

function pinUrl(url: URL, ip: string): string {
  const host = url.hostname;
  const isV6 = ip.includes(":");
  const netloc = isV6 ? `[${ip}]` : ip;
  return url.toString().replace(host, netloc);
}

const USER_AGENT = "RankraBot/1.0";

/**
 * Real network path. Connects to the already-validated IP while keeping the
 * hostname for the Host header, TLS SNI and certificate checks, so DNS cannot
 * be swapped between validation and connection.
 */
async function pinnedRequest(url: URL, ip: string, timeoutMs: number, maxBytes: number): Promise<Response> {
  const mod = url.protocol === "https:" ? await import("node:https") : await import("node:http");
  const zlib = await import("node:zlib");
  const family = ip.includes(":") ? 6 : 4;
  return new Promise<Response>((resolve, reject) => {
    const req = mod.request(
      url,
      {
        method: "GET",
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
          "Accept-Encoding": "gzip, deflate, br",
        },
        lookup: (_host, options, cb) => {
          if (typeof options === "object" && options.all) cb(null, [{ address: ip, family }]);
          else cb(null, ip, family);
        },
      },
      (msg) => {
        const enc = String(msg.headers["content-encoding"] ?? "").toLowerCase();
        const stream =
          enc === "gzip"
            ? msg.pipe(zlib.createGunzip())
            : enc === "br"
              ? msg.pipe(zlib.createBrotliDecompress())
              : enc === "deflate"
                ? msg.pipe(zlib.createInflate())
                : msg;
        const chunks: Buffer[] = [];
        let size = 0;
        stream.on("data", (c: Buffer) => {
          size += c.length;
          if (size > maxBytes) {
            req.destroy();
            reject(new FetchError("too_large", "Response too large"));
            return;
          }
          chunks.push(c);
        });
        stream.on("error", () => reject(new FetchError("http_error", "Could not read the response")));
        stream.on("end", () => {
          const headers = new Headers();
          for (const [k, v] of Object.entries(msg.headers)) {
            if (k === "content-encoding" || k === "content-length" || v == null) continue;
            headers.set(k, Array.isArray(v) ? v.join(", ") : v);
          }
          const status = msg.statusCode ?? 502;
          const noBody = status === 204 || status === 304 || (status >= 300 && status < 400);
          resolve(new Response(noBody ? null : Buffer.concat(chunks), { status, headers }));
        });
      },
    );
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      reject(new FetchError("timeout", "Fetch timed out"));
    });
    req.on("error", () => reject(new FetchError("unreachable", "Could not connect")));
    req.end();
  });
}

export async function safeFetch(urlInput: string, opts: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const fetchFn = opts.fetch ?? fetch;
  const resolve = opts.resolveHost ?? defaultResolve;
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX;
  const maxRedirects = opts.maxRedirects ?? DEFAULT_REDIRECTS;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT;

  let current = checkUrl(urlInput);
  const chain: string[] = [];

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const ips = await resolve(current.hostname);
    if (!ips.length) throw new FetchError("unreachable", "Could not resolve host");
    const ip = ips.find((a) => isPublicAddress(a)) ?? ips[0]!;
    if (!isPublicAddress(ip)) throw new FetchError("blocked", "Resolved to a non-public address");
    let res: Response;
    if (opts.fetch) {
      // Injected fetch (tests): address the validated IP directly.
      const pinned = pinUrl(current, ip);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        res = await fetchFn(pinned, {
          redirect: "manual",
          signal: controller.signal,
          headers: { Host: current.hostname, "User-Agent": USER_AGENT },
        });
      } catch {
        throw new FetchError("timeout", "Fetch timed out");
      } finally {
        clearTimeout(timer);
      }
    } else {
      res = await pinnedRequest(current, ip, timeoutMs, maxBytes);
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) throw new FetchError("http_error", `Redirect without location (${res.status})`);
      chain.push(current.toString());
      if (chain.length > maxRedirects) throw new FetchError("too_many_redirects", "Too many redirects");
      current = checkUrl(new URL(loc, current).toString());
      continue;
    }

    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > maxBytes) throw new FetchError("too_large", "Response too large");
    const text = new TextDecoder("utf-8", { fatal: false }).decode(buf);
    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => {
      headers[k.toLowerCase()] = v;
    });
    if (opts.accept?.length) {
      const ct = (headers["content-type"] ?? "").toLowerCase();
      if (!opts.accept.some((a) => ct.includes(a))) throw new FetchError("not_html", "Unexpected content type");
    }
    return {
      url: current.toString(),
      status: res.status,
      text,
      bodyBytes: buf.byteLength,
      headers,
    };
  }
  throw new FetchError("too_many_redirects", "Too many redirects");
}
