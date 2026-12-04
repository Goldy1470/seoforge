/**
 * Admin GraphQL mapping (2025-01) — executed in production by the hosted app, not called from CI.
 *
 * Product SEO: productUpdate(product: { id, seo: { title, description } })
 * Collection SEO: collectionUpdate(input: { id, seo: { title, description } })
 * Page SEO: pageUpdate(id, page: { title, bodyHtml }) + metafields global.title_tag / description_tag
 * Article SEO: articleUpdate(id, article: { title, summary, body })
 * Image alt: fileUpdate / productUpdate media (productImageUpdate deprecated — use Media API)
 * Redirect: urlRedirectCreate(urlRedirect: { path, target }) — APPROVAL tier in Rankra
 */
export const ADMIN_GRAPHQL_OPERATIONS = {
  productSeo: "productUpdate",
  collectionSeo: "collectionUpdate",
  pageSeo: "pageUpdate",
  articleSeo: "articleUpdate",
  redirect: "urlRedirectCreate",
} as const;
