import type { Metadata } from "next";
import { Suspense } from "react";
import { AuditForm } from "@/components/marketing/audit-form";
import { PageHero } from "@/components/marketing/sections";
import { breadcrumbLd, ld } from "@/lib/site";

export const metadata: Metadata = {
  title: "Free SEO audit",
  description:
    "Enter your website address and get a scored SEO audit with a prioritised fix list and ready-to-use fix files. Free, no account needed.",
  alternates: { canonical: "/free-seo-audit" },
};

const CHECKS = [
  ["Structure", "Title, description, headings, canonical and how the page is laid out for a reader in a hurry."],
  ["Content", "Whether the page answers a question directly, with specifics an assistant could quote."],
  ["Trust", "Who is behind the page: organisation details, contact information, schema markup."],
  ["AI access", "Whether ChatGPT, Claude, Perplexity and Gemini crawlers are allowed to read the site."],
];

export default function FreeAuditPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={ld(breadcrumbLd("Free SEO audit", "/free-seo-audit"))} />
      <PageHero
        eyebrow="Free SEO audit"
        title={
          <>
            Find out what’s holding your site back, <span className="mark">in about a minute</span>.
          </>
        }
        lead="Enter your address. Rankra reads the page, scores it, and lists what to fix first, with the exact text to paste in. No account, no card."
      />
      <section className="wrap pb-24">
        <Suspense fallback={<div className="sheet h-44" aria-hidden="true" />}>
          <AuditForm />
        </Suspense>
      </section>
      <section className="rule">
        <div className="wrap grid gap-12 py-20 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <p className="eyebrow">What it checks</p>
            <h2 className="h-lg mt-4">The same checks the agent runs every week.</h2>
            <p className="mt-4 max-w-md text-ink-2">
              The free audit reads the one page you enter. Connected sites get every page checked, plus Google Search
              Console data and rankings.
            </p>
          </div>
          <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {CHECKS.map(([t, b]) => (
              <div key={t} className="border-t border-ink pt-4">
                <dt className="font-serif text-2xl">{t}</dt>
                <dd className="mt-2 text-[0.9375rem] text-ink-2">{b}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </>
  );
}
