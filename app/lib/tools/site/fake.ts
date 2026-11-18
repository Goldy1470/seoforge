import type { SeoFields, SiteConnector, WriteResult } from "./types";

export function createFakeSiteConnector(): SiteConnector {
  const store = new Map<string, SeoFields>();
  let changeSeq = 0;
  const change = (): WriteResult => ({ changeId: `chg_${++changeSeq}`, status: "applied" });
  return {
    detect: async () => "custom",
    listContent: async () => [{ id: "home", kind: "page", url: "https://example.com/" }],
    getContent: async (ref) => ({ html: "<html></html>", fields: store.get(ref.id) }),
    getSeoFields: async (ref) => store.get(ref.id) ?? {},
    setSeoFields: async (ref, fields) => {
      store.set(ref.id, { ...store.get(ref.id), ...fields });
      return change();
    },
    stageApproval: async () => ({ changeId: `draft_${++changeSeq}`, status: "draft" }),
    setAltText: async () => change(),
    setSchema: async () => change(),
    setRobotsRules: async () => change(),
    setLlmsTxt: async () => change(),
    createDraft: async () => ({ changeId: `chg_${++changeSeq}`, status: "draft" }),
    publishApproved: async (id) => ({ changeId: id, status: "applied" }),
    setRedirect: async () => change(),
    revert: async (id) => ({ changeId: id, status: "applied" }),
    health: async () => ({ ok: true }),
  };
}
