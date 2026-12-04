import * as cheerio from "cheerio";

export type AuditContext = {
  url: string;
  origin: string;
  protocol: string;
  status_code: number;
  html: string;
  html_bytes: number;
  $: cheerio.CheerioAPI;
  text: string;
  word_count: number;
  robots_txt: string | null;
  llms_txt: string | null;
  query?: string | null;
  now: number;
};

export class AuditPageError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function htmlBytes(html: string): number {
  return Buffer.byteLength(html, "utf-8");
}

export function normalizeUrl(raw: unknown): string {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) throw new AuditPageError(400, "A URL is required");
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parts: URL;
  try {
    parts = new URL(withScheme);
  } catch {
    throw new AuditPageError(400, `Invalid URL: ${raw}`);
  }
  const host = parts.hostname || "";
  if (!["http:", "https:"].includes(parts.protocol) || !host || /\s/.test(host)) {
    throw new AuditPageError(400, `Invalid URL: ${raw}`);
  }
  return withScheme;
}

export function auditContextFromHtml(
  html: string,
  opts: {
    url?: string;
    protocol?: string;
    robots_txt?: string | null;
    llms_txt?: string | null;
    now?: number;
    text?: string;
    html_bytes?: number;
    status_code?: number;
  } = {},
): AuditContext {
  const url = opts.url ?? "https://example.com/page";
  const parsed = new URL(url);
  const $ = cheerio.load(html);
  const $text = cheerio.load(html);
  $text("script, style, noscript, template, svg").remove();
  const bodyText = $text("body").length ? $text("body").text() : $text.root().text();
  let extracted = bodyText.replace(/\s+/g, " ").trim();
  if (opts.text !== undefined) extracted = opts.text;
  const word_count = extracted ? extracted.split(/\s+/).length : 0;
  return {
    url,
    origin: `${parsed.protocol}//${parsed.host}`,
    protocol: opts.protocol ?? parsed.protocol.replace(":", ""),
    status_code: opts.status_code ?? 200,
    html,
    html_bytes: opts.html_bytes ?? htmlBytes(html),
    $,
    text: extracted,
    word_count,
    robots_txt: opts.robots_txt ?? null,
    llms_txt: opts.llms_txt ?? null,
    query: null,
    now: opts.now ?? Date.UTC(2026, 5, 1) / 1000,
  };
}
