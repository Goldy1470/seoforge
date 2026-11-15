import type { MetadataRoute } from "next";
import { SITE, abs } from "@/lib/site";

const PAGES: { path: string; priority: number }[] = [
  { path: "/", priority: 1 },
  { path: "/features", priority: 0.8 },
  { path: "/technical-seo", priority: 0.8 },
  { path: "/geo-optimization", priority: 0.8 },
  { path: "/integrations", priority: 0.7 },
  { path: "/pricing", priority: 0.8 },
  { path: "/free-seo-audit", priority: 0.9 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES.map((p) => ({
    url: abs(p.path) || SITE.url,
    lastModified: SITE.updated,
    changeFrequency: "weekly",
    priority: p.priority,
  }));
}
