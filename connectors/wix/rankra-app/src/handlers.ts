import { Journal } from "./journal";
import { FakeWixAdmin } from "./fake-wix";
import { isAllowed } from "./allowlist";
import { REPORT_MODE_HINT, WIX_PLATFORM_LIMITS } from "./platform-limits";
import type { SeoFields, WixItemType } from "./types";

export type HandlerDeps = { admin: FakeWixAdmin; journal: Journal; siteId: string };

function cid(prefix: string, id: string) {
  return `wx_${prefix}_${id}`;
}

function itemType(payload: Record<string, unknown>): WixItemType {
  const t = String(payload.itemType ?? "STATIC_PAGE");
  if (t === "BLOG_POST" || t === "PRODUCT" || t === "STATIC_PAGE") return t;
  return "STATIC_PAGE";
}

export function handleInvoke(operation: string, payload: Record<string, unknown>, deps: HandlerDeps) {
  if (!isAllowed(operation)) return { error: "operation_not_allowed" };

  switch (operation) {
    case "health":
      return { ok: true, siteId: deps.siteId };
    case "detect":
      return { platform: "wix", api: "item_seo_tags_v1", limits: WIX_PLATFORM_LIMITS };
    case "list_content":
      return { items: deps.admin.listContent() };
    case "get_seo":
      return {
        fields: deps.admin.getSeo(itemType(payload), String(payload.id ?? payload.itemId ?? "")),
      };
    case "set_seo": {
      const it = itemType(payload);
      const id = String(payload.id ?? payload.itemId ?? "");
      const fields = (payload.fields ?? {}) as SeoFields;
      const publish = Boolean(payload.publish);
      const patch: Record<string, string> = {};
      if (fields.title) patch.title = fields.title;
      if (fields.metaDescription) patch.metaDescription = fields.metaDescription;
      if (fields.robots) patch.robots = fields.robots;
      const { before, after } = deps.admin.setSeo(it, id, patch, publish);
      const changeId = cid("seo", `${it}_${id}`);
      deps.journal.record(changeId, before, after);
      return {
        changeId,
        status: "applied",
        note: WIX_PLATFORM_LIMITS.itemSeoTags,
      };
    }
    case "set_alt": {
      const productId = String(payload.id ?? payload.itemId ?? "");
      const alt = String(payload.alt ?? "");
      const { before, after } = deps.admin.setAlt(productId, alt);
      const changeId = cid("alt", productId);
      deps.journal.record(changeId, before, after);
      return { changeId, status: "applied", limit: WIX_PLATFORM_LIMITS.imageAlt };
    }
    case "set_schema": {
      const it = itemType(payload);
      const id = String(payload.id ?? payload.itemId ?? "page_home");
      const jsonLd = String(payload.jsonLd ?? "");
      const { before, after } = deps.admin.setSeo(it, id, { jsonLd }, false);
      const changeId = cid("schema", `${it}_${id}`);
      deps.journal.record(changeId, before, after);
      return {
        changeId,
        status: "applied",
        limit: WIX_PLATFORM_LIMITS.schemaScript,
      };
    }
    case "set_robots": {
      const it = itemType(payload);
      const id = String(payload.id ?? payload.itemId ?? "page_home");
      const rules = String(payload.rules ?? "noindex,nofollow");
      const { before, after } = deps.admin.setSeo(it, id, { robots: rules }, false);
      const changeId = cid("robots", `${it}_${id}`);
      deps.journal.record(changeId, before, after);
      return {
        changeId,
        status: "applied",
        note: WIX_PLATFORM_LIMITS.sitewideRobots,
      };
    }
    case "set_llms":
      return {
        changeId: "llms_skip",
        status: "skipped",
        reason: WIX_PLATFORM_LIMITS.llmsTxt,
        reportMode: REPORT_MODE_HINT,
      };
    case "create_draft": {
      const ref = (payload.ref ?? {}) as { id?: string; title?: string };
      const itemId = ref.id ?? `draft_${Date.now()}`;
      deps.admin.createDraftPage(itemId, ref.title ?? "Draft page");
      return { changeId: cid("draft", itemId), status: "draft", itemType: "STATIC_PAGE", itemId };
    }
    case "publish_approved": {
      const raw = String(payload.changeId ?? "");
      const parts = raw.split("_");
      const itemId = parts[parts.length - 1] ?? "";
      if (itemId) deps.admin.setSeo("STATIC_PAGE", itemId, {}, true);
      return { changeId: raw, status: "applied", publish: true };
    }
    case "set_redirect":
      return {
        changeId: "redirect_skip",
        status: "skipped",
        reason: WIX_PLATFORM_LIMITS.redirects,
        reportMode: REPORT_MODE_HINT,
      };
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
