import { Journal } from "./journal";
import { FakeWebflowAdmin } from "./fake-webflow";
import { isAllowed } from "./allowlist";
import { WEBFLOW_PLATFORM_LIMITS } from "./platform-limits";
import type { SeoFields } from "./types";

export type HandlerDeps = { admin: FakeWebflowAdmin; journal: Journal; siteId: string };

function cid(prefix: string, id: string) {
  return `wf_${prefix}_${id}`;
}

export function handleInvoke(operation: string, payload: Record<string, unknown>, deps: HandlerDeps) {
  if (!isAllowed(operation)) return { error: "operation_not_allowed" };

  switch (operation) {
    case "health":
      return { ok: true, siteId: deps.siteId };
    case "detect":
      return { platform: "webflow", api: "data_v2", limits: WEBFLOW_PLATFORM_LIMITS };
    case "list_content":
      return { items: deps.admin.listContent() };
    case "get_seo":
      return { fields: deps.admin.getSeo(String(payload.id ?? "")) };
    case "set_seo": {
      const id = String(payload.id ?? "");
      const fields = (payload.fields ?? {}) as SeoFields;
      const { before, after } = deps.admin.setSeo(id, fields);
      const changeId = cid("seo", id);
      deps.journal.record(changeId, before, after);
      return { changeId, status: "applied" };
    }
    case "set_alt": {
      const imageId = String(payload.imageId ?? payload.id ?? "");
      const alt = String(payload.alt ?? "");
      const { before, after } = deps.admin.setAlt(imageId, alt);
      const changeId = cid("alt", imageId);
      deps.journal.record(changeId, before, after);
      return { changeId, status: "applied" };
    }
    case "set_schema": {
      const pageId = String(payload.pageId ?? payload.id ?? "page_home");
      const jsonLd = String(payload.jsonLd ?? "");
      const script = `<script type="application/ld+json">${jsonLd}</script>`;
      const { before, after } = deps.admin.setPageCustomCode(pageId, script);
      const changeId = cid("schema", pageId);
      deps.journal.record(changeId, before, after);
      return { changeId, status: "applied", via: WEBFLOW_PLATFORM_LIMITS.schema };
    }
    case "set_robots":
      return { changeId: "robots_skip", status: "skipped", reason: WEBFLOW_PLATFORM_LIMITS.robotsTxt };
    case "set_llms":
      return { changeId: "llms_skip", status: "skipped", reason: WEBFLOW_PLATFORM_LIMITS.llmsTxt };
    case "create_draft": {
      const ref = (payload.ref ?? {}) as { title?: string; slug?: string };
      const id = deps.admin.createDraftPage(ref.title ?? "Draft", ref.slug ?? "draft");
      return { changeId: cid("draft", id), status: "draft", id };
    }
    case "publish_approved": {
      const raw = String(payload.changeId ?? "");
      const target = raw.includes("draft") ? raw.split("_").pop() ?? "" : String(payload.id ?? "");
      if (target) deps.admin.publish(target);
      return {
        changeId: raw,
        status: "applied",
        note: WEBFLOW_PLATFORM_LIMITS.sitewidePublish,
      };
    }
    case "set_redirect": {
      const from = String(payload.from ?? "");
      const to = String(payload.to ?? "");
      const row = deps.admin.createRedirect(from, to);
      return { changeId: row.id, status: "draft", limit: WEBFLOW_PLATFORM_LIMITS.redirects };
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
