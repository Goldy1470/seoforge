import type { Metadata } from "next";
import Link from "next/link";
import { CtaBand, Faq, PageHero, type QA } from "@/components/marketing/sections";
import { AUDIT_PATH, PLANS, breadcrumbLd, ld } from "@/lib/site";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "Rankra pricing: an AI SEO agent that maintains your site every week for a fraction of what an agency costs. Plans by number of sites and weekly changes.",
  alternates: { canonical: "/pricing" },
};

const n = (v: number) => v.toLocaleString("en-US");

const ROWS: { label: string; get: (l: (typeof PLANS)[number]["limits"]) => string }[] = [
  { label: "Websites", get: (l) => n(l.sites) },
  { label: "Pages checked per site", get: (l) => n(l.pages_fetched) },
  { label: "Changes per week", get: (l) => n(l.changes_per_week) },
  { label: "New page drafts per month", get: (l) => n(l.new_drafts_per_month) },
  { label: "AI answer checks per month", get: (l) => n(l.ai_citation_checks_per_month) },
  { label: "Team seats", get: (l) => n(l.seats) },
  { label: "Your own branding", get: (l) => (l.white_label ? "Yes" : "—") },
];

const INCLUDED = [
  "Weekly agent run on every connected site",
  "Approval inbox for bigger changes",
  "Undo on every change",
  "Before-and-after results per change",
  "AI crawler access checks",
  "Daily health checks and alerts",
  "Weekly report email",
  "Google Search Console and GA4 connection",
];

const FAQ: QA[] = [
  {
    q: "What counts as a change?",
    a: "One edit to one thing on your site: a rewritten title, a new schema block, an alt text. The weekly cap is the most changes Rankra will make in a week on that plan. You can set a lower cap yourself.",
  },
  {
    q: "What happens when I hit a limit?",
    a: "Rankra stops for the week, tells you in the report what it would have done next, and carries on the following week.",
  },
  {
    q: "Can I cancel?",
    a: "Yes, any time. Changes already made stay on your site, and you can undo any of them before you leave.",
  },
  {
    q: "Is the free audit really free?",
    a: "Yes. It needs no account and no card, and you can download the fix files and apply them yourself.",
  },
];

export default function PricingPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={ld(breadcrumbLd("Pricing", "/pricing"))} />
      <PageHero
        eyebrow="Pricing"
        title={
          <>
            An SEO employee, for <span className="mark">a fraction</span> of an agency.
          </>
        }
        lead="Every plan does the same work with the same guardrails. Plans differ by how many sites and how many changes a week."
      />

      <section className="wrap pb-10">
        <div className="grid gap-px overflow-hidden rounded-[14px] border border-line bg-line md:grid-cols-2 xl:grid-cols-4">
          {PLANS.map((p) => {
            const featured = p.id === "growth";
            return (
              <article key={p.id} className={`flex flex-col p-7 ${featured ? "bg-ink text-paper on-ink" : "bg-card"}`}>
                <h2 className="font-serif text-3xl">{p.name}</h2>
                <p className={`mt-1 min-h-11 text-[0.9375rem] ${featured ? "text-mute-dark" : "text-ink-2"}`}>{p.blurb}</p>
                <p className="mt-6 flex items-baseline gap-1.5">
                  {p.price != null ? (
                    <>
                      <span className="font-serif text-6xl leading-none">${p.price}</span>
                      <span className={`text-sm ${featured ? "text-mute-dark" : "text-mute"}`}>/ month</span>
                    </>
                  ) : (
                    <span className="font-serif text-5xl leading-[1.2]">Let’s talk</span>
                  )}
                </p>
                <ul className={`mt-7 flex-1 space-y-2.5 border-t pt-6 text-[0.9375rem] ${featured ? "border-line-dark" : "border-line"}`}>
                  <li>
                    {n(p.limits.sites)} {p.limits.sites === 1 ? "website" : "websites"}
                  </li>
                  <li>{n(p.limits.changes_per_week)} changes a week</li>
                  <li>{n(p.limits.new_drafts_per_month)} new page drafts a month</li>
                  <li>{n(p.limits.seats)} team seats</li>
                  {p.limits.white_label ? <li>Reports under your brand</li> : null}
                </ul>
                <Link
                  href={p.price != null ? "/sign-up" : AUDIT_PATH}
                  className={`btn mt-8 ${featured ? "btn-lime" : "btn-line"}`}
                >
                  {p.price != null ? `Start with ${p.name}` : "Start with an audit"}
                </Link>
              </article>
            );
          })}
        </div>
        <p className="mt-4 text-sm text-mute">Prices in US dollars, billed monthly. Taxes may apply.</p>
      </section>

      <section className="wrap py-20">
        <h2 className="h-lg">Every plan includes</h2>
        <ul className="mt-8 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-4">
          {INCLUDED.map((i) => (
            <li key={i} className="border-t border-line py-4 text-[0.9375rem]">
              {i}
            </li>
          ))}
        </ul>
      </section>

      <section className="wrap pb-24">
        <h2 className="h-lg">Compare the limits</h2>
        <div className="mt-8 overflow-x-auto">
          <table className="table min-w-[40rem]">
            <thead>
              <tr>
                <th scope="col">&nbsp;</th>
                {PLANS.map((p) => (
                  <th key={p.id} scope="col">
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r.label}>
                  <th scope="row">{r.label}</th>
                  {PLANS.map((p) => (
                    <td key={p.id} className="mono">
                      {r.get(p.limits)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rule">
        <div className="wrap grid gap-12 py-24 lg:grid-cols-[0.8fr_1.2fr]">
          <h2 className="h-xl">Pricing questions.</h2>
          <Faq items={FAQ} />
        </div>
      </section>

      <CtaBand title="Not sure yet? Start with the free audit." />
    </>
  );
}
