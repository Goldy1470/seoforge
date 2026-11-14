export type Platform = "wordpress" | "shopify" | "webflow" | "wix" | "squarespace" | "custom";
export function detectPlatform(html: string, headers: Record<string, string> = {}): Platform {
  const h = html.toLowerCase();
  if (h.includes("wp-content") || h.includes("/wp-includes/")) return "wordpress";
  if (h.includes("cdn.shopify.com") || headers["x-shopify-stage"]) return "shopify";
  if (h.includes("webflow.css") || h.includes("data-wf-page")) return "webflow";
  if (h.includes("static.wixstatic.com") || h.includes("wix.com")) return "wix";
  if (h.includes("squarespace.com") || headers["server"]?.toLowerCase().includes("squarespace")) return "squarespace";
  return "custom";
}
