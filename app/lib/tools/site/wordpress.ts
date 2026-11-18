import { createHmac, createHash, randomBytes } from "node:crypto";
import type { SeoFields, SiteConnector, WriteResult } from "./types";

export type WordPressConnectorConfig = {
  siteUrl: string;
  signingSecret: string;
  requestTimeoutMs?: number;
  fetch?: typeof fetch;
};

function signRequest(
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

async function invoke(
  cfg: WordPressConnectorConfig,
  operation: string,
  data: Record<string, unknown> = {},
): Promise<unknown> {
  const base = cfg.siteUrl.replace(/\/$/, "");
  const path = "/wp-json/rankra/v1/invoke";
  const url = `${base}${path}`;
  const body = JSON.stringify({ operation, ...data });
  const ts = Math.floor(Date.now() / 1000);
  const nonce = randomBytes(16).toString("hex");
  const signature = signRequest(cfg.signingSecret, ts, nonce, "POST", path, body);
  const fetchFn = cfg.fetch ?? fetch;
  const res = await fetchFn(url, {
    method: "POST",
    signal: AbortSignal.timeout(cfg.requestTimeoutMs ?? 30_000),
    headers: {
      "content-type": "application/json",
      "x-rankra-timestamp": String(ts),
      "x-rankra-nonce": nonce,
      "x-rankra-signature": signature,
    },
    body,
  });
  if (!res.ok) throw new Error(`WordPress connector HTTP ${res.status}`);
  return res.json();
}

export function createWordPressConnector(cfg: WordPressConnectorConfig): SiteConnector {
  return {
    detect: async () => {
      const r = (await invoke(cfg, "detect", { meta: {} })) as { platform?: string };
      return r.platform === "wordpress" ? "wordpress" : "unknown";
    },
    listContent: async () => [],
    getContent: async () => ({}),
    getSeoFields: async (ref) => {
      const r = (await invoke(cfg, "get_seo", { id: ref.id, url: ref.url })) as { fields?: SeoFields };
      return r.fields ?? {};
    },
    setSeoFields: async (ref, fields, _tier) => {
      const r = (await invoke(cfg, "set_seo", { id: ref.id, url: ref.url, fields })) as { changeId?: string };
      return { changeId: r.changeId ?? `wp_${ref.id}`, status: "applied" } satisfies WriteResult;
    },
    setAltText: async (ref, imageId, alt) => {
      const r = (await invoke(cfg, "set_alt", { id: ref.id, url: ref.url, imageId, alt })) as { changeId?: string };
      return { changeId: r.changeId ?? `alt_${imageId}`, status: "applied" };
    },
    setSchema: async (_ref, jsonLd) => {
      const r = (await invoke(cfg, "set_schema", { jsonLd })) as { changeId?: string };
      return { changeId: r.changeId ?? "schema", status: "applied" };
    },
    setRobotsRules: async (rules) => {
      await invoke(cfg, "set_robots", { rules });
      return { changeId: "robots", status: "applied" };
    },
    setLlmsTxt: async (body) => {
      await invoke(cfg, "set_llms", { body });
      return { changeId: "llms", status: "applied" };
    },
    createDraft: async (ref, body) => {
      const r = (await invoke(cfg, "create_draft", { ref, body })) as { changeId?: string };
      return { changeId: r.changeId ?? "draft", status: "draft" };
    },
    publishApproved: async (changeId) => {
      await invoke(cfg, "publish_approved", { changeId });
      return { changeId, status: "applied" };
    },
    setRedirect: async (from, to) => {
      const r = (await invoke(cfg, "set_redirect", { from, to })) as { changeId?: string };
      return { changeId: r.changeId ?? "redirect", status: "draft" };
    },
    revert: async (changeId) => {
      await invoke(cfg, "revert", { changeId });
      return { changeId, status: "applied" };
    },
    health: async () => {
      const r = (await invoke(cfg, "health")) as { ok?: boolean };
      return { ok: !!r.ok };
    },
  };
}
