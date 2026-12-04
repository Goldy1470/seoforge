/** Live: PATCH https://www.wixapis.com/seo-metatags-server/v1/item-seo-tags/{itemType}/{itemId} */
export const WIX_API_OPERATIONS = {
  setItemSeoTags: "PATCH /v1/item-seo-tags/{itemType}/{itemId}",
  bulkSetItemSeoTags: "POST /v1/bulk/item-seo-tags/{itemType}",
} as const;
