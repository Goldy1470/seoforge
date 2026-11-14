import type { SeoFields } from "./types";

export type PageRow = {
  id: string;
  title: string;
  slug: string;
  draft: boolean;
  seo: { title?: string; metaDescription?: string };
  openGraph: {
    title?: string;
    description?: string;
    titleCopied?: boolean;
    descriptionCopied?: boolean;
  };
  customCode?: string;
};

export type CmsItem = {
  id: string;
  collectionId: string;
  slug: string;
  seo: { title?: string; metaDescription?: string };
  draft: boolean;
};

export type AssetRow = { id: string; alt?: string };

export type RedirectRow = { id: string; from: string; to: string; status: "draft" | "applied" };

export class FakeWebflowAdmin {
  pages = new Map<string, PageRow>();
  cmsItems = new Map<string, CmsItem>();
  assets = new Map<string, AssetRow>();
  redirects = new Map<string, RedirectRow>();

  constructor() {
    this.pages.set("page_home", {
      id: "page_home",
      title: "Home",
      slug: "",
      draft: false,
      seo: { title: "Home", metaDescription: "Welcome" },
      openGraph: { titleCopied: true, descriptionCopied: true },
    });
    this.cmsItems.set("cms_1", {
      id: "cms_1",
      collectionId: "col_blog",
      slug: "first-post",
      seo: { title: "First post", metaDescription: "Intro" },
      draft: false,
    });
    this.assets.set("asset_1", { id: "asset_1", alt: "hero" });
  }

  listContent() {
    const pages = [...this.pages.values()].map((p) => ({ id: p.id, kind: "page" as const }));
    const posts = [...this.cmsItems.values()].map((c) => ({ id: c.id, kind: "post" as const }));
    return [...pages, ...posts];
  }

  getSeo(id: string): SeoFields {
    const page = this.pages.get(id);
    if (page) {
      return {
        title: page.seo.title,
        metaDescription: page.seo.metaDescription,
        openGraphTitle: page.openGraph.title,
        openGraphDescription: page.openGraph.description,
      };
    }
    const item = this.cmsItems.get(id);
    if (item) {
      return { title: item.seo.title, metaDescription: item.seo.metaDescription };
    }
    return {};
  }

  setSeo(id: string, fields: SeoFields) {
    const page = this.pages.get(id);
    if (page) {
      const before = { seo: { ...page.seo }, openGraph: { ...page.openGraph } };
      if (fields.title !== undefined) page.seo.title = fields.title;
      if (fields.metaDescription !== undefined) page.seo.metaDescription = fields.metaDescription;
      if (fields.openGraphTitle !== undefined) {
        page.openGraph.title = fields.openGraphTitle;
        page.openGraph.titleCopied = false;
      }
      if (fields.openGraphDescription !== undefined) {
        page.openGraph.description = fields.openGraphDescription;
        page.openGraph.descriptionCopied = false;
      }
      return { before, after: { seo: { ...page.seo }, openGraph: { ...page.openGraph } } };
    }
    const item = this.cmsItems.get(id);
    if (!item) throw new Error("not_found");
    const before = { seo: { ...item.seo } };
    if (fields.title !== undefined) item.seo.title = fields.title;
    if (fields.metaDescription !== undefined) item.seo.metaDescription = fields.metaDescription;
    return { before, after: { seo: { ...item.seo } } };
  }

  setAlt(assetId: string, alt: string) {
    const asset = this.assets.get(assetId);
    if (!asset) throw new Error("asset_not_found");
    const before = { alt: asset.alt ?? "" };
    asset.alt = alt;
    return { before, after: { alt } };
  }

  setPageCustomCode(pageId: string, code: string) {
    const page = this.pages.get(pageId);
    if (!page) throw new Error("not_found");
    const before = { customCode: page.customCode ?? "" };
    page.customCode = code;
    return { before, after: { customCode: code } };
  }

  createDraftPage(title: string, slug: string) {
    const id = `page_draft_${this.pages.size + 1}`;
    this.pages.set(id, {
      id,
      title,
      slug,
      draft: true,
      seo: {},
      openGraph: { titleCopied: true, descriptionCopied: true },
    });
    return id;
  }

  publish(id: string) {
    const page = this.pages.get(id);
    if (page) page.draft = false;
    const item = this.cmsItems.get(id);
    if (item) item.draft = false;
  }

  createRedirect(from: string, to: string) {
    const id = `redir_${this.redirects.size + 1}`;
    const row: RedirectRow = { id, from, to, status: "draft" };
    this.redirects.set(id, row);
    return row;
  }
}
