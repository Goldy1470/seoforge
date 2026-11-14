/** See docs/webflow-api-gaps.md */
export const WEBFLOW_PLATFORM_LIMITS = {
  robotsTxt: "no_public_robots_txt_api",
  llmsTxt: "not_native_host_llms_via_custom_code_or_report",
  sitewidePublish: "publish_is_site_or_collection_scoped_not_per_page_micro",
  redirects: "301_redirects_limited_verify_per_site_plan",
  schema: "page_or_site_custom_code_endpoints_only",
} as const;
