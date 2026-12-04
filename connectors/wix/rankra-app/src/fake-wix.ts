import type { SeoTagSet, WixItemType } from "./types";

export type WixItem = {
  itemType: WixItemType;
  itemId: string;
  title: string;
  published: boolean;
  tags: SeoTagSet;
  imageAlt?: string;
};

export class FakeWixAdmin {
  items = new Map<string, WixItem>();

  constructor() {
    this.items.set("STATIC_PAGE:page_home", {
      itemType: "STATIC_PAGE",
      itemId: "page_home",
      title: "Home",
      published: true,
      tags: { title: "Home", metaDescription: "Welcome" },
    });
    this.items.set("BLOG_POST:post_1", {
      itemType: "BLOG_POST",
      itemId: "post_1",
      title: "Hello",
      published: true,
      tags: { title: "Hello", metaDescription: "First post" },
    });
    this.items.set("PRODUCT:prod_1", {
      itemType: "PRODUCT",
      itemId: "prod_1",
      title: "Mug",
      published: true,
      tags: { title: "Mug", metaDescription: "Ceramic mug" },
      imageAlt: "mug photo",
    });
  }

  key(itemType: WixItemType, itemId: string) {
    return `${itemType}:${itemId}`;
  }

  listContent() {
    return [...this.items.values()].map((i) => ({
      id: i.itemId,
      itemType: i.itemType,
      kind: i.itemType === "PRODUCT" ? "product" : i.itemType === "BLOG_POST" ? "post" : "page",
    }));
  }

  getSeo(itemType: WixItemType, itemId: string) {
    const row = this.items.get(this.key(itemType, itemId));
    if (!row) return {};
    return {
      title: row.tags.title,
      metaDescription: row.tags.metaDescription,
      robots: row.tags.robots,
      schemaJsonLd: row.tags.jsonLd,
    };
  }

  setSeo(itemType: WixItemType, itemId: string, fields: Partial<SeoTagSet>, publish = false) {
    const row = this.items.get(this.key(itemType, itemId));
    if (!row) throw new Error("not_found");
    const before = { tags: { ...row.tags }, published: row.published };
    row.tags = { ...row.tags, ...fields };
    if (itemType === "STATIC_PAGE" && publish) row.published = true;
    return { before, after: { tags: { ...row.tags }, published: row.published } };
  }

  setAlt(productId: string, alt: string) {
    const row = this.items.get(this.key("PRODUCT", productId));
    if (!row) throw new Error("not_product");
    const before = { imageAlt: row.imageAlt ?? "" };
    row.imageAlt = alt;
    return { before, after: { imageAlt: alt } };
  }

  createDraftPage(itemId: string, title: string) {
    this.items.set(this.key("STATIC_PAGE", itemId), {
      itemType: "STATIC_PAGE",
      itemId,
      title,
      published: false,
      tags: {},
    });
    return itemId;
  }
}
