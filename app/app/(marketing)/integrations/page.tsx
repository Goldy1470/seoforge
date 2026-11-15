import type { Metadata } from "next";
import { BrandIcon, hasBrand } from "@/components/marketing/brand";
import { AuditLink, CtaBand, PageHero } from "@/components/marketing/sections";
import { breadcrumbLd, ld } from "@/lib/site";

export const metadata: Metadata = {
  title: "Integrations",
  description:
    "What Rankra can change on WordPress, Shopify, Webflow, Wix and GitHub-hosted sites, and what it can't. An honest capability table for each platform.",
  alternates: { canonical: "/integrations" },
};

type Cell = "yes" | "ask" | "no";

const COLS = ["WordPress", "Shopify", "Webflow", "Wix", "GitHub"] as const;

/** Capabilities per platform, taken from the connector gap docs in /docs. */
const MATRIX: { label: string; cells: [Cell, Cell, Cell, Cell, Cell] }[] = [
  { label: "Page titles and descriptions", cells: ["yes", "yes", "yes", "yes", "ask"] },
  { label: "Image alt text", cells: ["yes", "yes", "yes", "yes", "ask"] },
  { label: "Schema markup", cells: ["yes", "no", "yes", "yes", "ask"] },
  { label: "AI crawler rules (robots.txt)", cells: ["yes", "no", "no", "no", "ask"] },
  { label: "llms.txt", cells: ["yes", "no", "no", "no", "ask"] },
  { label: "New page drafts", cells: ["ask", "ask", "ask", "ask", "ask"] },
  { label: "Redirects", cells: ["ask", "ask", "ask", "no", "ask"] },
];

const CELL: Record<Cell, { text: string; cls: string }> = {
  yes: { text: "Does it", cls: "tag-auto" },
  ask: { text: "With approval", cls: "tag-ask" },
  no: { text: "Instructions", cls: "tag-plain" },
};

const PLATFORMS = [
  {
    name: "WordPress",
    how: "A small plugin you install and connect in one click.",
    note: "Works with Yoast, Rank Math and All in One SEO. On pages built with Elementor or Divi, Rankra edits SEO fields, schema and alt text, and leaves the page body alone.",
  },
  {
    name: "Shopify",
    how: "An app you install from your Shopify admin.",
    note: "Covers products, collections, pages and blog articles. Shopify doesn’t let apps write robots.txt or sitewide schema directly, so those come as instructions.",
  },
  {
    name: "Webflow",
    how: "Connect your Webflow site with one sign-in.",
    note: "Covers page settings, CMS items and asset alt text. Webflow publishes the whole site at once, so Rankra only publishes after your approval queue is clear.",
  },
  {
    name: "Wix",
    how: "An app you add to your Wix site.",
    note: "Covers SEO settings for pages, blog posts and products. Wix has no way for apps to manage redirects or llms.txt, so those come as instructions.",
  },
  {
    name: "GitHub",
    how: "For custom-built sites. Install the GitHub app on your repository.",
    note: "Every change arrives as a pull request with a clear description. Rankra never pushes to your main branch; undo is a revert.",
  },
  {
    name: "Everything else",
    how: "Squarespace and other platforms get report mode.",
    note: "The full audit, a prioritised list with the exact text to paste in, click-by-click instructions, and downloadable fix files.",
  },
];

const DATA = [
  ["Google Search Console", "Clicks, impressions, positions, and index status for your pages."],
  ["Google Analytics 4", "Traffic, including visits that arrive from AI assistants."],
];

export default function IntegrationsPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={ld(breadcrumbLd("Integrations", "/integrations"))} />
      <PageHero
        eyebrow="Integrations"
        title={
          <>
            What Rankra can change on your platform, <span className="mark">and what it can’t</span>.
          </>
        }
        lead="Every platform allows different things. Where Rankra can’t make a change itself, it gives you the exact fix and where to click."
      >
        <AuditLink>Check my site’s platform</AuditLink>
      </PageHero>

      <section className="wrap pb-24">
        <div className="overflow-x-auto">
          <table className="table min-w-[52rem]">
            <thead>
              <tr>
                <th scope="col">Change</th>
                {COLS.map((c) => (
                  <th key={c} scope="col">
                    <span className="flex items-center gap-2 text-ink">
                      <BrandIcon name={c} size={16} />
                      {c}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MATRIX.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  {row.cells.map((c, i) => (
                    <td key={COLS[i]}>
                      <span className={`tag ${CELL[c].cls}`}>{CELL[c].text}</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-5 max-w-2xl text-sm text-mute">
          “With approval” means Rankra prepares the change and waits for your yes. On GitHub every change is a pull
          request, so everything is approved by you. “Instructions” means the platform doesn’t allow it, so you get the
          fix to apply by hand.
        </p>
      </section>

      <section className="rule">
        <div className="wrap py-24">
          <h2 className="h-xl max-w-2xl">How each one connects.</h2>
          <div className="mt-12 grid gap-px overflow-hidden rounded-[14px] border border-line bg-line md:grid-cols-2 lg:grid-cols-3">
            {PLATFORMS.map((p) => (
              <article key={p.name} className="lift bg-card p-7">
                {hasBrand(p.name) ? (
                  <span className="mb-5 flex size-12 items-center justify-center rounded-xl border border-line bg-paper">
                    <BrandIcon name={p.name} size={24} color={p.name !== "GitHub"} />
                  </span>
                ) : (
                  <span className="mono mb-5 flex size-12 items-center justify-center rounded-xl border border-line bg-paper text-mute">
                    +
                  </span>
                )}
                <h3 className="font-serif text-3xl">{p.name}</h3>
                <p className="mt-3 font-medium">{p.how}</p>
                <p className="mt-2 text-[0.9375rem] text-ink-2">{p.note}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="rule">
        <div className="wrap grid gap-12 py-24 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <p className="eyebrow">Your data</p>
            <h2 className="h-lg mt-4">It reads your numbers from Google, with your sign-in.</h2>
          </div>
          <dl>
            {DATA.map(([t, b]) => (
              <div key={t} className="grid gap-2 border-t border-line py-5 sm:grid-cols-[14rem_1fr]">
                <dt className="flex items-center gap-2.5 font-medium">
                  {hasBrand(t) ? <BrandIcon name={t} size={18} color /> : null}
                  {t}
                </dt>
                <dd className="text-ink-2">{b}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <CtaBand />
    </>
  );
}
