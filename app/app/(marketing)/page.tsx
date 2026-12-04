import type { Metadata } from "next";
import Link from "next/link";
import { BrandIcon, type BrandName } from "@/components/marketing/brand";
import { BotAccessCard, OutcomeCard, ReportEmail, WorkLog } from "@/components/marketing/artifacts";
import { AuditStartForm } from "@/components/marketing/audit-start-form";
import { CtaBand, Faq, SectionHead, TierGrid, type QA } from "@/components/marketing/sections";
import { PLANS, SITE, abs, ld } from "@/lib/site";

export const metadata: Metadata = {
  title: { absolute: `${SITE.name} — The AI SEO agent that does the work` },
  description: SITE.description,
  alternates: { canonical: "/" },
};

const PLATFORMS: BrandName[] = ["WordPress", "Shopify", "Webflow", "Wix", "GitHub"];

const LOOP = [
  {
    n: "01",
    title: "Looks",
    body: "Reads every page on your site, your Google Search Console data, your rankings, and whether AI assistants can read you.",
  },
  {
    n: "02",
    title: "Decides",
    body: "Ranks every issue by how much it could help against how much work it is, then picks this week’s list.",
  },
  {
    n: "03",
    title: "Does the work",
    body: "Applies the safe fixes on your site. Bigger changes are prepared as drafts and wait for your yes.",
  },
  {
    n: "04",
    title: "Checks",
    body: "Compares the week before each change with the week after, using your own Google data.",
  },
  {
    n: "05",
    title: "Tells you",
    body: "One email on Monday: what changed, what moved, and what needs you.",
  },
];

const startPrice = PLANS[0]?.price;

const OPTIONS = [
  {
    name: "An agency",
    cost: "$1,500–5,000 a month",
    work: "Does the work, slowly",
    proof: "A monthly PDF",
  },
  {
    name: "SEO tools",
    cost: "$100–500 a month",
    work: "Lists problems. You fix them.",
    proof: "Dashboards you have to read",
  },
  {
    name: "Nothing",
    cost: "Free, until it isn’t",
    work: "Nobody",
    proof: "You find out when traffic drops",
  },
  {
    name: "Rankra",
    cost: startPrice ? `From $${startPrice} a month` : "A fraction of an agency",
    work: "Does the work, every week",
    proof: "Before and after, per change",
    us: true,
  },
];

const FAQ: QA[] = [
  {
    q: "Will it break my website?",
    a: "It is built not to. Small, safe fixes are applied automatically; anything bigger is prepared as a draft and waits for your approval. Every change is logged with the old and new value and can be undone. New sites start in dry-run mode, where Rankra shows what it would change without touching anything.",
  },
  {
    q: "What does it actually change?",
    a: "Page titles, meta descriptions, image alt text, schema markup, internal links, canonical tags, and the rules that decide whether AI crawlers can read your site. New pages and content rewrites are always drafts until you approve them.",
  },
  {
    q: "Do you guarantee rankings?",
    a: "No, and nobody honestly can. Rankra does the work that good SEO requires and reports what moved afterwards, using your own Google data. Technical fixes usually register within weeks. Ranking gains often take three to six months.",
  },
  {
    q: "Which platforms does it work with?",
    a: "WordPress, Shopify, Webflow, Wix, and custom sites through GitHub pull requests. What Rankra can change differs by platform. On any other platform you get the full audit with step-by-step fix instructions.",
  },
  {
    q: "Do I need to know SEO?",
    a: "No. You get one plain-language email a week, the occasional approve or reject decision, and an undo button on everything.",
  },
  {
    q: "How is this different from an AI blog writer?",
    a: "Rankra maintains your whole site. It does not mass-publish articles. When it writes a new page, it writes one page about a question your customers are asking, and you approve it before it goes live.",
  },
];

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={ld({
          "@context": "https://schema.org",
          "@graph": [
            { "@type": "Organization", "@id": abs("/#org"), name: SITE.name, url: abs("/") },
            { "@type": "WebSite", "@id": abs("/#site"), name: SITE.name, url: abs("/"), publisher: { "@id": abs("/#org") } },
            {
              "@type": "SoftwareApplication",
              name: SITE.name,
              applicationCategory: "BusinessApplication",
              operatingSystem: "Web",
              description: SITE.description,
              url: abs("/"),
              publisher: { "@id": abs("/#org") },
            },
          ],
        })}
      />

      {/* Hero */}
      <section className="hero-grid">
      <div className="wrap grid grid-cols-1 min-w-0 items-center gap-14 pb-20 pt-14 sm:pt-20 lg:grid-cols-[1.08fr_0.92fr] lg:gap-12 lg:pb-28">
        <div className="min-w-0">
          <p className="eyebrow rise">AI SEO agent · works every week · asks first</p>
          <h1 className="display rise mt-6" style={{ "--i": 1 } as React.CSSProperties}>
            SEO that gets <span className="mark">done</span>, not reported.
          </h1>
          <p className="lead rise mt-7" style={{ "--i": 2 } as React.CSSProperties}>
            Rankra looks after your website’s SEO every week. It makes the safe fixes itself, asks before anything
            bigger, and shows you what moved.
          </p>
          <div className="rise mt-9" style={{ "--i": 3 } as React.CSSProperties}>
            <AuditStartForm />
            <p className="text-sm text-mute">Free audit. No account, no card.</p>
          </div>
        </div>
        <div className="min-w-0 lg:pl-4">
          <WorkLog />
        </div>
      </div>
      </section>

      {/* Platforms */}
      <section className="rule border-b border-line">
        <div className="wrap flex flex-wrap items-baseline gap-x-10 gap-y-3 py-6">
          <p className="eyebrow">Makes changes on</p>
          <ul className="flex flex-wrap gap-x-9 gap-y-3 font-serif text-2xl">
            {PLATFORMS.map((p) => (
              <li key={p} className="brand-chip flex items-center gap-2.5">
                <BrandIcon name={p} size={24} />
                {p}
              </li>
            ))}
          </ul>
          <Link href="/integrations" className="link ml-auto text-sm text-ink-2">
            What it can change on each
          </Link>
        </div>
      </section>

      {/* Problem */}
      <section className="wrap py-24 sm:py-32">
        <SectionHead
          eyebrow="The problem"
          title={
            <>
              Your SEO list keeps growing. <span className="italic">Nobody is working through it.</span>
            </>
          }
          lead="You already know the site needs attention. Each way of getting it handled has a catch."
        />
        <div className="reveal mt-14 grid gap-px overflow-hidden rounded-[14px] border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          {OPTIONS.map((o) => (
            <div key={o.name} className={`p-6 sm:p-7 ${o.us ? "bg-lime" : "bg-card"}`}>
              <h3 className="font-serif text-3xl">{o.name}</h3>
              <dl className="mt-6 space-y-4 text-[0.9375rem]">
                {[
                  ["Cost", o.cost],
                  ["The work", o.work],
                  ["Proof", o.proof],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className={`mono text-[0.6875rem] uppercase tracking-[0.08em] ${o.us ? "text-ink-2" : "text-mute"}`}>
                      {k}
                    </dt>
                    <dd className="mt-0.5">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </section>

      {/* Loop */}
      <section className="rule">
        <div className="wrap py-24 sm:py-32">
          <SectionHead
            eyebrow="How it works"
            title="The same five steps, every week."
            lead="Connect your site once. After that the week runs without you, apart from the decisions that should be yours."
          />
          <ol className="mt-14 grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-5">
            {LOOP.map((s) => (
              <li key={s.n} className="reveal border-t border-ink pt-5">
                <p className="mono text-mute">{s.n}</p>
                <h3 className="mt-3 font-serif text-[1.75rem] leading-tight">{s.title}</h3>
                <p className="mt-3 text-[0.9375rem] text-ink-2">{s.body}</p>
              </li>
            ))}
          </ol>
          <p className="mt-12">
            <Link href="/features" className="link">
              See each step in detail
            </Link>
          </p>
        </div>
      </section>

      {/* Guardrails */}
      <section className="on-ink">
        <div className="wrap py-24 sm:py-32">
          <div className="max-w-3xl">
            <p className="eyebrow">Guardrails</p>
            <h2 className="h-xl mt-4">
              It’s your website. Rankra <span className="mark">asks first</span>.
            </h2>
            <p className="lead mt-5">
              Every kind of change has a rule. You can tighten the rules, protect specific pages, or switch everything
              off with one button.
            </p>
          </div>
          <div className="reveal mt-14">
            <TierGrid />
          </div>
          <ul className="mt-10 grid gap-x-10 gap-y-6 text-[0.9375rem] sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Undo on everything", "Each change keeps the old value. One click puts it back."],
              ["Dry run by default", "New sites start in preview. Nothing is written until you say so."],
              ["Weekly limits", "A cap on how many changes it can make, set by you."],
              ["Kill switch", "Stops all changes immediately."],
            ].map(([t, b]) => (
              <li key={t} className="border-t border-line-dark pt-4">
                <p className="font-medium text-paper">{t}</p>
                <p className="mt-1 text-mute-dark">{b}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Proof */}
      <section className="wrap grid items-center gap-14 py-24 sm:py-32 lg:grid-cols-2">
        <div className="reveal">
          <p className="eyebrow">Proof</p>
          <h2 className="h-xl mt-4">Every change gets a before and an after.</h2>
          <p className="lead mt-5">
            Rankra measures each change against your own Google data: the seven days before, and the seven days after.
            You see what moved. It doesn’t claim credit it can’t show.
          </p>
          <ul className="mt-8 flex flex-wrap gap-2">
            <li className="tag tag-auto">Improved</li>
            <li className="tag tag-plain">No real change</li>
            <li className="tag tag-never">Declined</li>
            <li className="tag tag-ask">Not enough data</li>
          </ul>
        </div>
        <div className="reveal">
          <OutcomeCard />
        </div>
      </section>

      {/* AI search */}
      <section className="on-ink">
        <div className="wrap grid items-center gap-14 py-24 sm:py-32 lg:grid-cols-2">
          <div className="order-2 lg:order-1">
            <BotAccessCard />
          </div>
          <div className="order-1 lg:order-2">
            <p className="eyebrow">AI search</p>
            <h2 className="h-xl mt-4">Can ChatGPT even read your site?</h2>
            <p className="lead mt-5">
              People now ask AI assistants what to buy and who to hire. Many sites block those assistants by accident.
              Rankra checks 17 AI crawlers, fixes the access rules, and keeps your pages in a shape they can quote.
            </p>
            <p className="mt-8">
              <Link href="/geo-optimization" className="btn btn-line">
                How AI search visibility works
              </Link>
            </p>
          </div>
        </div>
      </section>

      {/* Report */}
      <section className="wrap grid items-center gap-14 py-24 sm:py-32 lg:grid-cols-2">
        <div className="reveal">
          <p className="eyebrow">What you see</p>
          <h2 className="h-xl mt-4">One email on Monday. That’s the whole job.</h2>
          <p className="lead mt-5">
            No dashboard to learn. The report says what was changed, what moved, and what needs a decision from you. If
            something looks wrong, undo it in one click.
          </p>
        </div>
        <div className="reveal">
          <ReportEmail />
        </div>
      </section>

      {/* FAQ */}
      <section className="rule">
        <div className="wrap grid gap-12 py-24 sm:py-32 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <p className="eyebrow">Questions</p>
            <h2 className="h-xl mt-4">Fair things to ask.</h2>
          </div>
          <Faq items={FAQ} />
        </div>
      </section>

      <CtaBand />
    </>
  );
}
