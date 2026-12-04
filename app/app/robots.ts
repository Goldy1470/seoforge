import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

/** App and API routes stay out of search; marketing pages are open to all crawlers, AI ones included. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/dashboard", "/onboarding", "/approvals", "/reports", "/citations", "/alerts", "/settings", "/team", "/billing", "/sign-in", "/sign-up"],
    },
    sitemap: `${SITE.url}/sitemap.xml`,
  };
}
