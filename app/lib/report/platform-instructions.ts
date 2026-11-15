import type { Platform } from "@/lib/core/platform/detect";

const FALLBACK = "Use your CMS SEO panel or HTML head tags";

const PATHS: Partial<Record<Platform, string>> = {
  squarespace: "Pages → page → SEO → page title / description",
  wix: "Marketing & SEO → SEO Tools → SEO Settings (per page)",
  webflow: "Pages panel → page cog → SEO settings",
  shopify: "Products/Pages → Search engine listing",
  wordpress: "Post/Page → Yoast/Rank Math sidebar (or use Rankra plugin)",
  custom: "Edit HTML <title> and meta description in your template",
};

export function clickPathFor(platform: Platform, topic: "title" | "description" | "schema" | "robots"): string {
  const base = PATHS[platform] ?? FALLBACK;
  if (topic === "robots") {
    return platform === "wordpress"
      ? "Rankra plugin or SEO plugin → robots"
      : `${base}; robots.txt often at site root / hosting CDN`;
  }
  if (topic === "schema") {
    return platform === "wordpress"
      ? "Rankra or SEO plugin → schema / JSON-LD"
      : `${base}; or inject JSON-LD in custom code where allowed`;
  }
  return base;
}
