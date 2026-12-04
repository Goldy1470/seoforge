import { Journal } from "./journal";
import { FakeShopifyAdmin } from "./fake-admin";
import { isAllowed } from "./allowlist";
import { SHOPIFY_PLATFORM_LIMITS } from "./platform-limits";
import type { SeoFields } from "./types";

export type HandlerDeps = {
  admin: FakeShopifyAdmin;
  journal: Journal;
  shopDomain: string;
};

export type InvokeResult = Record<string, unknown>;

function changeId(prefix: string, id: string) {
  return `sh_${prefix}_${id.replace(/\W/g, "_")}`;
}

export function handleInvoke(
  operation: string,
  payload: Record<string, unknown>,
  deps: HandlerDeps,
): InvokeResult {
  if (!isAllowed(operation)) {
    return { error: "operation_not_allowed" };
  }

  switch (operation) {
    case "health":
      return { ok: true, shop: deps.shopDomain };
    case "detect":
      return { platform: "shopify", api: "admin_graphql", limits: SHOPIFY_PLATFORM_LIMITS };
    case "list_content":
      return { items: deps.admin.listContent() };
    case "get_seo": {
      const id = String(payload.id ?? "");
      return { fields: deps.admin.getSeo(id) };
    }
    case "set_seo": {
      const id = String(payload.id ?? "");
      const fields = (payload.fields ?? {}) as SeoFields;
      const { before, after } = deps.admin.setSeo(id, fields);
      const cid = changeId("seo", id);
      deps.journal.record(cid, before, after);
      return { changeId: cid, status: "applied" };
    }
    case "set_alt": {
      const id = String(payload.id ?? "");
      const imageId = String(payload.imageId ?? "");
      const alt = String(payload.alt ?? "");
      const { before, after } = deps.admin.setAlt(id, imageId, alt);
      const cid = changeId("alt", imageId);
      deps.journal.record(cid, before, after);
      return { changeId: cid, status: "applied" };
    }
    case "set_schema":
      return {
        changeId: "schema_skipped",
        status: "skipped",
        reason: SHOPIFY_PLATFORM_LIMITS.jsonLd,
      };
    case "set_robots":
      return {
        changeId: "robots_partial",
        status: "skipped",
        reason: SHOPIFY_PLATFORM_LIMITS.robotsTxt,
        hint: "Use per-resource metafield seo.hidden via set_seo path in production",
      };
    case "set_llms":
      return {
        changeId: "llms_skipped",
        status: "skipped",
        reason: SHOPIFY_PLATFORM_LIMITS.llmsTxt,
      };
    case "create_draft": {
      const ref = (payload.ref ?? {}) as { handle?: string };
      const body = String(payload.body ?? "");
      const id = deps.admin.createDraftPage(ref.handle ?? "draft-page", body);
      return { changeId: changeId("draft", id), status: "draft", id };
    }
    case "publish_approved": {
      const changeId = String(payload.changeId ?? "");
      const targetId = changeId.includes("draft") ? changeId.split("_").slice(-3).join("_") : "";
      if (targetId.startsWith("gid")) deps.admin.publishResource(targetId);
      return { changeId, status: "applied" };
    }
    case "set_redirect": {
      const from = String(payload.from ?? "");
      const to = String(payload.to ?? "");
      const row = deps.admin.createRedirect(from, to);
      return { changeId: row.id, status: "draft", limit: SHOPIFY_PLATFORM_LIMITS.redirects };
    }
    case "revert": {
      const changeId = String(payload.changeId ?? "");
      const before = deps.journal.revert(changeId);
      if (!before) return { error: "unknown_change" };
      return { changeId, status: "reverted", restored: before };
    }
    case "disconnect":
      return { ok: true };
    default:
      return { error: "unhandled" };
  }
}
