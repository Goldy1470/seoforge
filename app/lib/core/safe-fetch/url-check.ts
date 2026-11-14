import { isIPv4, isIPv6, isGlobal } from "node:net";
export class FetchError extends Error { code: string; constructor(code: string, message: string) { super(message); this.code = code; } }
function inBlocked(ip: string): boolean {
  try {
    if (isIPv4(ip)) {
      const [a,b,c,d] = ip.split(".").map(Number);
      if (a === 10 || a === 127 || a === 0) return true;
      if (a === 169 && b === 254) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      if (a >= 224) return true;
    } else if (isIPv6(ip)) {
      const low = ip.toLowerCase();
      if (low === "::1" || low.startsWith("fe80:") || low.startsWith("fc") || low.startsWith("fd") || low === "::") return true;
    }
  } catch { return true; }
  return false;
}
export function isPublicAddress(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, "");
  const mapped = clean.match(/::ffff:(\d+\.\d+\.\d+\.\d+)/i);
  if (mapped) return isPublicAddress(mapped[1]);
  if (inBlocked(clean)) return false;
  if (!isIPv4(clean) && !isIPv6(clean)) return false;
  try {
    return isGlobal(clean);
  } catch {
    return true;
  }
}
export function checkUrl(value: string, ports: string[] = ["", "80", "443"]): URL {
  let u: URL;
  try { u = new URL(value.trim()); } catch { throw new FetchError("invalid_url", "Not a URL"); }
  if (!["http:", "https:"].includes(u.protocol)) throw new FetchError("invalid_url", "Only http and https pages can be read");
  if (u.username || u.password) throw new FetchError("invalid_url", "URLs with credentials are not read");
  const port = u.port || (u.protocol === "https:" ? "443" : "80");
  if (!ports.includes(port)) throw new FetchError("invalid_url", "Only the standard web ports are read");
  const host = u.hostname;
  if (isIPv4(host) || isIPv6(host)) {
    if (!isPublicAddress(host)) throw new FetchError("blocked", `${host} is not a public address`);
  } else if (host === "localhost") throw new FetchError("blocked", "localhost is not a public address");
  u.hash = "";
  return u;
}
