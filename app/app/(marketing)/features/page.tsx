import type { Metadata } from "next";
import { OutcomeCard, ReportEmail, WorkLog } from "@/components/marketing/artifacts";
import { AuditLink, CtaBand, PageHero, TierGrid } from "@/components/marketing/sections";
import { breadcrumbLd, ld } from "@/lib/site";

export const metadata: Metadata = {
  title: "How it works",
  description:
    "How Rankra's AI SEO agent works: it reads your site and Google data, picks the week's highest-impact fixes, applies the safe ones, asks about the rest, and measures the result.",
  alternates: { canonical: "/features" },
};

const STEPS = [
  {
    n: "01",
    title: "It reads your site and your numbers",
    body: "Each week Rankra fetches your pages and checks them against its rules: titles, descriptions, headings, schema, internal links, speed blockers, and whether AI crawlers are allowed in. It pulls clicks, impressions and positions from Google Search Console, and rankings and keyword data for the searches that matter to you.",
    points: ["Every page, up to your plan’s limit", "Google Search Console and GA4", "Rankings and AI answer checks"],
  },
  {
    n: "02",
    title: "It decides what’s worth doing this week",
    body: "Everything it finds goes into one list, scored by likely impact against effort. A page sitting at position 8 with hundreds of impressions outranks a cosmetic fix on a page nobody visits. Each item it picks comes with a one-line reason you can read.",
    points: ["One ranked list, not nine dashboards", "A written reason for every pick", "Stays inside your weekly cap"],
  },
  {
    n: "03",
    title: "It makes the changes",
    body: "Safe fixes are written straight to your site through your platform’s connector. Bigger changes, like a new page or a rewrite, are prepared as drafts and sent to your approval inbox. Nothing in the second group goes live without you.",
    points: ["Old and new value saved for every change", "Drafts for anything that needs you", "Protected pages are never auto-edited"],
  },
  {
    n: "04",
    title: "It checks whether it helped",
    body: "For each change, Rankra compares the seven days before with the seven days after, on the same page and the same search. Small wobbles are ignored. The verdict is recorded once: improved, no real change, declined, or not enough data.",
    points: ["Your own Google data", "No verdict until the full week has passed", "Missing data is never shown as zero"],
  },
  {
    n: "05",
    title: "It tells you, in plain words",
    body: "One email a week: what was changed, what moved, and what needs a decision. Between reports, daily checks watch for broken pages, pages accidentally hidden from Google, and sharp ranking drops.",
    points: ["Weekly report", "Alerts when something breaks", "Automatic undo if a change breaks a page"],
  },
];

const VISUALS: Record<string, React.ReactNode> = {
  "03": <WorkLog />,
  "04": <OutcomeCard />,
  "05": <ReportEmail />,
};

export default function FeaturesPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={ld(breadcrumbLd("How it works", "/features"))} />
      <PageHero
        eyebrow="How it works"
        title={
          <>
            One loop, run every week, with <span className="mark">you in charge</span>.
          </>
        }
        lead="Rankra is a worker with a routine. Here is exactly what it does between one Monday and the next."
      >
        <AuditLink>See it on your site</AuditLink>
      </PageHero>

      <section className="wrap pb-10">
        {STEPS.map((s) => {
          const visual = VISUALS[s.n];
          return (
            <article key={s.n} className="rule grid gap-10 py-16 lg:grid-cols-[5rem_1fr_1fr] lg:gap-12">
              <p className="font-serif text-5xl leading-none text-mute">{s.n}</p>
              <div className="reveal">
                <h2 className="h-lg">{s.title}</h2>
                <p className="mt-4 max-w-xl text-ink-2">{s.body}</p>
              </div>
              <div className="reveal">
                {visual ?? (
                  <ul className="space-y-0">
                    {s.points.map((p) => (
                      <li key={p} className="border-t border-line py-4 font-serif text-2xl first:border-ink">
                        {p}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </article>
          );
        })}
      </section>

      <section className="on-ink">
        <div className="wrap py-24 sm:py-32">
          <p className="eyebrow">The rules it works under</p>
          <h2 className="h-xl mt-4 max-w-3xl">What it may do, what it must ask, what it never does.</h2>
          <p className="lead mt-5">
            You choose how much freedom it gets: approve everything, let it handle the safe fixes, or anything in
            between. These rules hold at every setting.
          </p>
          <div className="reveal mt-14">
            <TierGrid />
          </div>
        </div>
      </section>

      <CtaBand />
    </>
  );
}
