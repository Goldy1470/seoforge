import type { Metadata } from "next";
import Link from "next/link";
import { BotAccessCard } from "@/components/marketing/artifacts";
import { AuditLink, CtaBand, Faq, type QA } from "@/components/marketing/sections";
import { breadcrumbLd, ld } from "@/lib/site";

export const metadata: Metadata = {
  title: "AI search visibility (GEO)",
  description:
    "Get found and quoted by ChatGPT, Perplexity, Claude and Google's AI Overviews. Rankra checks AI crawler access, makes your pages quotable, and tracks where you are cited.",
  alternates: { canonical: "/geo-optimization" },
};

const STAGES = [
  {
    n: "01",
    title: "Found",
    q: "Can AI crawlers read your site at all?",
    does: "Checks your robots.txt against 17 AI crawlers, fixes rules that block them by accident, and publishes an llms.txt file where your platform allows it.",
  },
  {
    n: "02",
    title: "Answered",
    q: "Do your pages answer the question directly?",
    does: "Looks for a short, direct answer near the top of each page and headings phrased the way people ask. Drafts rewrites for your approval.",
  },
  {
    n: "03",
    title: "Cited",
    q: "Do assistants actually quote you?",
    does: "Tracks the questions your customers ask and records whether your site appears in Google’s AI Overviews and in AI answers.",
  },
  {
    n: "04",
    title: "Chosen",
    q: "Can an assistant act on your page?",
    does: "Adds the schema that states your prices, opening hours and contact details in a form software can read.",
  },
];

const FAQ: QA[] = [
  {
    q: "What is GEO?",
    a: "GEO stands for generative engine optimisation: making your website easy for AI assistants such as ChatGPT, Perplexity, Claude and Google’s AI Overviews to read, understand and quote. It builds on normal SEO. A site that is hard for Google to read is hard for assistants too.",
  },
  {
    q: "What is llms.txt?",
    a: "A plain text file at the root of your site that gives AI systems a short, clean summary of your most important pages. It is a proposed convention, not a guarantee of anything, but it is cheap to publish and Rankra keeps it up to date.",
  },
  {
    q: "Can you guarantee ChatGPT will recommend my business?",
    a: "No. Nobody controls what an assistant says. Rankra removes the reasons you would be left out, such as blocked crawlers, pages that can’t be read, and missing facts, and then reports where you appear.",
  },
  {
    q: "How do you measure AI citations?",
    a: "Two ways, both labelled in your reports: Google AI Overview citations from search results data, and answers from AI model APIs with web search. API answers can differ from what the consumer apps show, and Rankra says so.",
  },
];

export default function GeoPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={ld(breadcrumbLd("AI search visibility", "/geo-optimization"))}
      />
      <section className="on-ink">
        <div className="wrap grid items-center gap-14 py-20 sm:py-28 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <p className="eyebrow rise">AI search visibility</p>
            <h1 className="h-xl rise mt-5" style={{ "--i": 1 } as React.CSSProperties}>
              Your next customer asked ChatGPT. <span className="mark">Were you in the answer?</span>
            </h1>
            <p className="lead rise mt-6" style={{ "--i": 2 } as React.CSSProperties}>
              AI assistants can only recommend businesses they can read. Rankra makes sure they can read yours, shapes
              your pages so they are easy to quote, and tracks where you show up.
            </p>
            <div className="rise mt-8" style={{ "--i": 3 } as React.CSSProperties}>
              <Link href="/free-seo-audit" className="btn btn-lime">
                Check my site free <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
          <BotAccessCard />
        </div>
      </section>

      <section className="wrap py-24 sm:py-32">
        <div className="max-w-3xl">
          <p className="eyebrow">Four stages</p>
          <h2 className="h-xl mt-4">From invisible to recommended.</h2>
          <p className="lead mt-5">Each stage depends on the one before it. Rankra works on all four, in order.</p>
        </div>
        <ol className="mt-14">
          {STAGES.map((s) => (
            <li key={s.n} className="reveal grid gap-x-10 gap-y-3 border-t border-line py-8 lg:grid-cols-[4rem_14rem_1fr_1.2fr]">
              <p className="mono text-mute">{s.n}</p>
              <h3 className="font-serif text-4xl leading-none">{s.title}</h3>
              <p className="font-medium">{s.q}</p>
              <p className="text-ink-2">{s.does}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="rule">
        <div className="wrap grid gap-12 py-24 lg:grid-cols-2">
          <div>
            <p className="eyebrow">Honest limits</p>
            <h2 className="h-lg mt-4">What this can and can’t do.</h2>
          </div>
          <div className="space-y-5 text-ink-2">
            <p>
              AI search is new and changes fast. Rankra works on the parts that are known to matter: whether crawlers
              can get in, whether the page says something specific, and whether the facts about your business are
              stated clearly.
            </p>
            <p>
              It reports citations as observations, with the date and the source. It doesn’t promise a place in any
              assistant’s answer, and it never scrapes consumer chat apps.
            </p>
            <AuditLink>Check my site free</AuditLink>
          </div>
        </div>
      </section>

      <section className="rule">
        <div className="wrap grid gap-12 py-24 lg:grid-cols-[0.8fr_1.2fr]">
          <h2 className="h-xl">AI search questions.</h2>
          <Faq items={FAQ} />
        </div>
      </section>

      <CtaBand />
    </>
  );
}
