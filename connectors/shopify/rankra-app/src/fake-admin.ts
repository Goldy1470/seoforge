import type { SeoFields } from "./types";

export type ResourceKind = "product" | "collection" | "page" | "article";

export type ShopifyResource = {
  id: string;
  kind: ResourceKind;
  handle: string;
  seo: SeoFields;
  images?: { id: string; alt?: string }[];
  bodyHtml?: string;
  published?: boolean;
};

export type RedirectRow = { id: string; from: string; to: string; status: "draft" | "applied" };

export class FakeShopifyAdmin {
  resources = new Map<string, ShopifyResource>();
  redirects = new Map<string, RedirectRow>();

  constructor() {
    this.seed();
  }

  private seed() {
    this.upsert({
      id: "gid://shopify/Product/1",
      kind: "product",
      handle: "cotton-tee",
      seo: { title: "Cotton tee", metaDescription: "Soft cotton" },
      images: [{ id: "img_1", alt: "shirt" }],
    });
    this.upsert({
      id: "gid://shopify/OnlineStorePage/1",
      kind: "page",
      handle: "about",
      seo: { title: "About us", metaDescription: "Our story" },
      published: true,
    });
  }

  upsert(r: ShopifyResource) {
    this.resources.set(r.id, r);
  }

  listContent() {
    return [...this.resources.values()].map((r) => ({
      id: r.id,
      kind: r.kind === "article" ? "post" : r.kind === "page" ? "page" : "product",
    }));
  }

  getSeo(id: string): SeoFields {
    return { ...this.resources.get(id)?.seo };
  }

  setSeo(id: string, fields: SeoFields) {
    const row = this.resources.get(id);
    if (!row) throw new Error("not_found");
    const before = { ...row.seo };
    row.seo = { ...row.seo, ...fields };
    return { before, after: { ...row.seo } };
  }

  setAlt(productId: string, imageId: string, alt: string) {
    const row = this.resources.get(productId);
    if (!row?.images) throw new Error("no_images");
    const img = row.images.find((i) => i.id === imageId);
    if (!img) throw new Error("image_not_found");
    const before = { alt: img.alt ?? "" };
    img.alt = alt;
    return { before, after: { alt } };
  }

  createDraftPage(handle: string, bodyHtml: string) {
    const id = `gid://shopify/OnlineStorePage/draft_${this.resources.size + 1}`;
    this.upsert({
      id,
      kind: "page",
      handle,
      seo: {},
      bodyHtml,
      published: false,
    });
    return id;
  }

  publishResource(id: string) {
    const row = this.resources.get(id);
    if (!row) throw new Error("not_found");
    row.published = true;
  }

  createRedirect(from: string, to: string): RedirectRow {
    const id = `redirect_${this.redirects.size + 1}`;
    const row: RedirectRow = { id, from, to, status: "draft" };
    this.redirects.set(id, row);
    return row;
  }

  applyRedirect(id: string) {
    const row = this.redirects.get(id);
    if (!row) throw new Error("not_found");
    row.status = "applied";
  }
}
