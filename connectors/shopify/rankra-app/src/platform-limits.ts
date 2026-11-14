/** Documented Admin API vs Rankra needs — see docs/shopify-api-gaps.md */
export const SHOPIFY_PLATFORM_LIMITS = {
  jsonLd: "theme_app_extension_or_app_embed_only",
  robotsTxt: "no_storefront_robots_api_use_per_resource_seo_hidden_metafield",
  llmsTxt: "not_native_use_theme_app_proxy",
  redirects: "urlRedirectCreate_requires_write_online_store_navigation",
} as const;

export type LimitKey = keyof typeof SHOPIFY_PLATFORM_LIMITS;
