import type { Metadata } from "next";
import Link from "next/link";
import { AuditLink, CtaBand, Faq, PageHero, type QA } from "@/components/marketing/sections";
import { breadcrumbLd, ld } from "@/lib/site";

export const metadata: Metadata = {
  title: "Technical SEO, fixed for you",
  description:
    "Rankra finds and fixes technical SEO problems every week: titles, descriptions, canonicals, schema, internal links, indexing and broken pages. Safe fixes applied, the rest explained.",
  alternates: { canonical: "/technical-seo" },
};

type Mode = "fix" | "ask" | "flag";

const MODE: Record<Mode, { text: string; cls: string }> = {
  fix: { text: "Fixes it", cls: "tag-auto" },
  ask: { text: "Fixes with approval", cls: "tag-ask" },
  flag: { text: "Flags it", cls: "tag-plain" },
};

const GROUPS: { title: string; intro: string; items: { name: string; why: string; mode: Mode }[] }[] = [
  {
    title: "On every page",
    intro: "The basics that decide whether someone clicks your result.",
    items: [
      { name: "Missing or duplicate titles", why: "The title is the headline of your search result.", mode: "fix" },
      { name: "Weak meta descriptions", why: "The description is your pitch under the headline.", mode: "fix" },
      { name: "Headings that don’t match what people ask", why: "Search engines and assistants read headings first.", mode: "ask" },
      { name: "Images without alt text", why: "Needed for accessibility and image search.", mode: "fix" },
      { name: "Wrong or missing canonical tags", why: "Tells Google which version of a page counts.", mode: "fix" },
    ],
  },
  {
    title: "Across the site",
    intro: "How your pages connect, and whether they can be found at all.",
    items: [
      { name: "Pages nothing links to", why: "If no page links to it, Google rarely visits it.", mode: "fix" },
      { name: "Important pages buried too deep", why: "Pages more than three clicks from home get less attention.", mode: "ask" },
      { name: "Missing schema markup", why: "Structured data makes rich results possible.", mode: "fix" },
      { name: "Pages that only work with JavaScript", why: "Many crawlers read the raw page and see nothing.", mode: "flag" },
      { name: "Slow-loading page elements", why: "Speed affects both rankings and visitors.", mode: "flag" },
    ],
  },
  {
    title: "Watched every day",
    intro: "The problems that cost the most when nobody notices.",
    items: [
      { name: "Pages that start returning errors", why: "A broken page loses its rankings quickly.", mode: "flag" },
      { name: "Pages accidentally hidden from Google", why: "One wrong setting can remove a page from search.", mode: "ask" },
      { name: "Pages that drop out of Google’s index", why: "You should hear about it the same day.", mode: "flag" },
      { name: "A Rankra change that breaks a page", why: "It’s undone automatically, and you’re told.", mode: "fix" },
    ],
  },
];

const FAQ: QA[] = [
  {
    q: "What is technical SEO?",
    a: "Technical SEO is the work that makes a website easy for search engines to find, read and understand: clear titles and descriptions, correct canonical tags, schema markup, sensible internal links, fast pages, and no broken or accidentally hidden pages.",
  },
  {
    q: "Does Rankra replace a crawler like Screaming Frog?",
    a: "For a business owner, largely yes: it checks your pages weekly and, unlike a crawler, fixes what it safely can. Specialists doing deep one-off audits of very large sites will still want a dedicated crawler.",
  },
  {
    q: "Will it change my site’s design or code?",
    a: "No. It works through your platform’s own settings for SEO fields, schema and alt text. It never edits your theme or site code. On custom sites it proposes changes as pull requests for you to review.",
  },
];

export default function TechnicalSeoPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={ld(breadcrumbLd("Technical SEO", "/technical-seo"))} />
      <PageHero
        eyebrow="Technical SEO"
        title={
          <>
            The technical SEO list, <span className="mark">worked through</span> every week.
          </>
        }
        lead="Audit tools hand you two hundred issues and leave. Rankra checks the same things, fixes what is safe to fix, and asks about the rest."
      >
        <AuditLink>Audit my site free</AuditLink>
      </PageHero>

      <section className="wrap pb-24">
        {GROUPS.map((g) => (
          <div key={g.title} className="rule grid gap-10 py-14 lg:grid-cols-[0.7fr_1.3fr]">
            <div className="reveal">
              <h2 className="h-lg">{g.title}</h2>
              <p className="mt-3 max-w-sm text-ink-2">{g.intro}</p>
            </div>
            <ul>
              {g.items.map((i) => (
                <li
                  key={i.name}
                  className="grid gap-x-6 gap-y-1 border-t border-line py-4 first:border-t-0 sm:grid-cols-[1fr_auto] sm:items-baseline"
                >
                  <div>
                    <p className="font-medium">{i.name}</p>
                    <p className="text-[0.9375rem] text-ink-2">{i.why}</p>
                  </div>
                  <span className={`tag ${MODE[i.mode].cls} justify-self-start`}>{MODE[i.mode].text}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <p className="rule pt-6 text-sm text-mute">
          What Rankra can fix directly depends on your platform. See{" "}
          <Link href="/integrations" className="link">
            what it can change on each
          </Link>
          .
        </p>
      </section>

      <section className="rule">
        <div className="wrap grid gap-12 py-24 lg:grid-cols-[0.8fr_1.2fr]">
          <h2 className="h-xl">Technical SEO questions.</h2>
          <Faq items={FAQ} />
        </div>
      </section>

      <CtaBand />
    </>
  );
}
