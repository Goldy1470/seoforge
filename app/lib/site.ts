import { DEFAULT_PLANS } from "@/lib/tools/billing/plans";

/** Single source of truth for marketing-site facts. Edit here, not in pages. */
export const SITE = {
  name: "Rankra",
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "https://rankra.ai").replace(/\/$/, ""),
  tagline: "The AI SEO agent that does the work",
  description:
    "Rankra maintains your website's SEO every week. It applies safe fixes itself, asks before bigger changes, can undo anything, and shows what moved.",
  /** Shown in sitemap lastModified. Bump when marketing content changes. */
  updated: "2026-11-15",
} as const;

export const NAV = [
  { href: "/features", label: "How it works" },
  { href: "/technical-seo", label: "Technical SEO" },
  { href: "/geo-optimization", label: "AI search" },
  { href: "/integrations", label: "Integrations" },
  { href: "/pricing", label: "Pricing" },
] as const;

export const AUDIT_PATH = "/free-seo-audit";

/** Monthly prices in USD. Limits come from DEFAULT_PLANS. */
const PRICE_USD: Record<string, number | null> = {
  starter: 59,
  growth: 99,
  pro: 199,
  agency: 399,
};

const BLURB: Record<string, string> = {
  starter: "One site, kept healthy every week.",
  growth: "More sites, more changes, more new pages.",
  pro: "For teams running a portfolio of sites.",
  agency: "Client sites under your own brand.",
};

export const PLANS = DEFAULT_PLANS.map((p) => ({
  id: p.id,
  name: p.name,
  price: PRICE_USD[p.id] ?? null,
  blurb: BLURB[p.id] ?? "",
  limits: {
    sites: p.limits.sites ?? 0,
    pages_fetched: p.limits.pages_fetched ?? 0,
    changes_per_week: p.limits.changes_per_week ?? 0,
    new_drafts_per_month: p.limits.new_drafts_per_month ?? 0,
    ai_citation_checks_per_month: p.limits.ai_citation_checks_per_month ?? 0,
    seats: p.limits.seats ?? 0,
    white_label: Boolean(p.limits.white_label),
  },
}));

export function abs(path: string): string {
  return `${SITE.url}${path === "/" ? "" : path}`;
}

/** JSON-LD script payload, escaped per Next.js guidance. */
export function ld(data: unknown): { __html: string } {
  return { __html: JSON.stringify(data).replace(/</g, "\\u003c") };
}

export function breadcrumbLd(name: string, path: string) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: abs("/") },
      { "@type": "ListItem", position: 2, name, item: abs(path) },
    ],
  };
}
