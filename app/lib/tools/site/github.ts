import { createHmac, createHash, randomBytes } from "node:crypto";
import type { SeoFields, SiteConnector, WriteResult } from "./types";

export type GitHubConnectorConfig = {
  appBaseUrl: string;
  owner: string;
  repo: string;
  signingSecret: string;
  fetch?: typeof fetch;
};

const PATH = "/api/rankra/invoke";

function sign(secret: string, ts: number, nonce: string, method: string, path: string, body: string) {
  const hash = createHash("sha256").update(body).digest("hex");
  return createHmac("sha256", secret)
    .update([String(ts), nonce, method.toUpperCase(), path, hash].join("\n"))
    .digest("hex");
}

async function invoke(cfg: GitHubConnectorConfig, operation: string, data: Record<string, unknown> = {}) {
  const body = JSON.stringify({ operation, owner: cfg.owner, repo: cfg.repo, ...data });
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
  if (!res.ok) throw new Error(`GitHub connector HTTP ${res.status}`);
  return res.json();
}

export function createGitHubConnector(cfg: GitHubConnectorConfig): SiteConnector {
  let lastBranch: string | undefined;

  return {
    detect: async () => {
      const r = (await invoke(cfg, "detect")) as { platform?: string };
      return r.platform === "github" ? "github" : "custom";
    },
    listContent: async () => {
      const r = (await invoke(cfg, "list_content")) as { items?: { id: string; kind: string }[] };
      return (r.items ?? []).map((i) => ({ id: i.id, kind: "page" as const }));
    },
    getContent: async () => ({}),
    getSeoFields: async () => ({}),
    setSeoFields: async (ref, fields, _tier) => {
      const r = (await invoke(cfg, "set_seo", { id: ref.id, fields })) as {
        changeId?: string;
        branch?: string;
        status?: string;
      };
      lastBranch = r.branch;
      return { changeId: r.changeId ?? "gh_seo", status: "draft" };
    },
    setAltText: async (ref, imageId, alt) => {
      const r = (await invoke(cfg, "set_alt", { id: ref.id, imageId, alt })) as { changeId?: string };
      return { changeId: r.changeId ?? "gh_alt", status: "draft" };
    },
    setSchema: async (ref, jsonLd) => {
      const r = (await invoke(cfg, "set_schema", { id: ref.id, jsonLd })) as { changeId?: string; branch?: string };
      lastBranch = r.branch;
      return { changeId: r.changeId ?? "gh_schema", status: "draft" };
    },
    setRobotsRules: async (rules) => {
      const r = (await invoke(cfg, "set_robots", { rules })) as { changeId?: string };
      return { changeId: r.changeId ?? "gh_robots", status: "draft" };
    },
    setLlmsTxt: async (body) => {
      const r = (await invoke(cfg, "set_llms", { body })) as { changeId?: string };
      return { changeId: r.changeId ?? "gh_llms", status: "draft" };
    },
    createDraft: async (ref, body) => {
      const r = (await invoke(cfg, "create_draft", { ref, body })) as { changeId?: string; branch?: string };
      lastBranch = r.branch;
      return { changeId: r.changeId ?? "gh_draft", status: "draft" };
    },
    publishApproved: async (changeId) => {
      const r = (await invoke(cfg, "publish_approved", { changeId, branch: lastBranch })) as { changeId?: string };
      return { changeId: r.changeId ?? changeId, status: "applied" };
    },
    setRedirect: async (from, to) => {
      const r = (await invoke(cfg, "set_redirect", { from, to })) as { status?: string };
      return { changeId: "gh_redirect", status: r.status === "draft" ? "draft" : "applied" };
    },
    revert: async (changeId) => {
      await invoke(cfg, "revert", { changeId });
      return { changeId, status: "applied" };
    },
    health: async () => ({ ok: Boolean(((await invoke(cfg, "health")) as { ok?: boolean }).ok) }),
  };
}
