export const WIX_PLATFORM_LIMITS = {
  itemSeoTags: "setItemSeoTags_replaces_full_tag_list",
  llmsTxt: "not_supported_use_report_mode",
  sitewideRobots: "no_robots_txt_api_use_per_item_meta_robots",
  redirects: "no_public_redirect_api_confirm_per_site",
  imageAlt: "product_store_media_limited_verify_per_catalog",
  schemaScript: "script_tags_restricted_send_full_tag_set",
} as const;

export const REPORT_MODE_HINT =
  "Unsupported on Wix via API — see docs/wix-api-gaps.md for click-path instructions.";
