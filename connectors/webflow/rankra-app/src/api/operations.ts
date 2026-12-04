/**
 * Data API v2 mapping (offline tests — live calls only in hosted app).
 *
 * Page SEO: PUT /v2/pages/{page_id} body { seo, openGraph, titleCopied flags }
 * CMS item SEO: PATCH /v2/collections/{collection_id}/items/{item_id}
 * Image alt: PATCH /v2/assets/{asset_id}
 * Custom code (JSON-LD): PUT /v2/pages/{page_id}/custom_code
 * Publish: POST /v2/sites/{site_id}/publish (site-wide — approval gating in Rankra)
 */
export const WEBFLOW_REST_OPERATIONS = {
  pageSeo: "PUT /v2/pages/{page_id}",
  cmsItem: "PATCH /v2/collections/{collection_id}/items/{item_id}",
  assetAlt: "PATCH /v2/assets/{asset_id}",
  pageCustomCode: "PUT /v2/pages/{page_id}/custom_code",
  sitePublish: "POST /v2/sites/{site_id}/publish",
} as const;
