import { createHmac, createHash, randomBytes } from "node:crypto";
import type { SeoFields, SiteConnector, WriteResult } from "./types";

export type WixConnectorConfig = {
  appBaseUrl: string;
  siteId: string;
  signingSecret: string;
  defaultItemType?: "STATIC_PAGE" | "BLOG_POST" | "PRODUCT";
  fetch?: typeof fetch;
};

const PATH = "/api/rankra/invoke";

function sign(secret: string, ts: number, nonce: string, method: string, path: string, body: string) {
  const hash = createHash("sha256").update(body).digest("hex");
  return createHmac("sha256", secret)
    .update([String(ts), nonce, method.toUpperCase(), path, hash].join("\n"))
    .digest("hex");
}

async function invoke(cfg: WixConnectorConfig, operation: string, data: Record<string, unknown> = {}) {
  const body = JSON.stringify({ operation, siteId: cfg.siteId, ...data });
  const ts = Math.floor(Date.now() / 1000);
  const nonce = randomBytes(16).toString("hex");
  const signature = sign(cfg.signingSecret, ts, nonce, "POST", PATH, body);
  const res = await (cfg.fetch ?? fetch)(`${cfg.appBaseUrl.replace(/\/$/, "")}${PATH}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-rankra-timestamp": String(ts),
      "x-rankra-nonce": nonce,
      "x-rankra-signature": signature,
    },
    body,
  });
  if (!res.ok) throw new Error(`Wix connector HTTP ${res.status}`);
  return res.json();
}

export function createWixConnector(cfg: WixConnectorConfig): SiteConnector {
  const itemType = cfg.defaultItemType ?? "STATIC_PAGE";
  const withType = (data: Record<string, unknown>) => ({ itemType, ...data });

  return {
    detect: async () => {
      const r = (await invoke(cfg, "detect")) as { platform?: string };
      return r.platform === "wix" ? "wix" : "unknown";
    },
    listContent: async () => {
      const r = (await invoke(cfg, "list_content")) as { items?: { id: string; kind: string }[] };
      return (r.items ?? []).map((i) => ({
        id: i.id,
        kind: i.kind === "product" ? "product" : i.kind === "post" ? "post" : "page",
      }));
    },
    getContent: async () => ({}),
    getSeoFields: async (ref) => {
      const r = (await invoke(cfg, "get_seo", withType({ id: ref.id }))) as { fields?: SeoFields };
      return r.fields ?? {};
    },
    setSeoFields: async (ref, fields, _tier) => {
      const r = (await invoke(cfg, "set_seo", withType({ id: ref.id, fields }))) as { changeId?: string };
      return { changeId: r.changeId ?? `wx_${ref.id}`, status: "applied" };
    },
    setAltText: async (ref, imageId, alt) => {
      const r = (await invoke(cfg, "set_alt", { id: ref.id, imageId, alt })) as { changeId?: string };
      return { changeId: r.changeId ?? `alt_${imageId}`, status: "applied" };
    },
    setSchema: async (ref, jsonLd) => {
      const r = (await invoke(cfg, "set_schema", withType({ id: ref.id, jsonLd }))) as { status?: string };
      return { changeId: "schema", status: r.status === "skipped" ? "skipped" : "applied" };
    },
    setRobotsRules: async (rules) => {
      const r = (await invoke(cfg, "set_robots", withType({ rules }))) as { status?: string };
      return { changeId: "robots", status: r.status === "skipped" ? "skipped" : "applied" };
    },
    setLlmsTxt: async (body) => {
      const r = (await invoke(cfg, "set_llms", { body })) as { status?: string };
      return { changeId: "llms", status: r.status === "skipped" ? "skipped" : "applied" };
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
      const r = (await invoke(cfg, "set_redirect", { from, to })) as { status?: string };
      return { changeId: "redirect", status: r.status === "skipped" ? "skipped" : "draft" };
    },
    revert: async (changeId) => {
      await invoke(cfg, "revert", { changeId });
      return { changeId, status: "applied" };
    },
    health: async () => ({ ok: Boolean(((await invoke(cfg, "health")) as { ok?: boolean }).ok) }),
  };
}
