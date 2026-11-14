export type WixItemType = "STATIC_PAGE" | "BLOG_POST" | "PRODUCT";

export type SeoTagSet = {
  title?: string;
  metaDescription?: string;
  robots?: string;
  jsonLd?: string;
};

export type SeoFields = {
  title?: string;
  metaDescription?: string;
  canonical?: string;
  robots?: string;
  schemaJsonLd?: string;
  llmsTxt?: string;
};
