import Link from "next/link";
import { AUDIT_PATH, ld } from "@/lib/site";
import { AuditStartForm } from "./audit-start-form";

export function PageHero({
  eyebrow,
  title,
  lead,
  children,
}: {
  eyebrow: string;
  title: React.ReactNode;
  lead: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <section className="wrap pb-14 pt-16 sm:pb-20 sm:pt-24">
      <p className="eyebrow rise">{eyebrow}</p>
      <h1 className="h-xl rise mt-5 max-w-4xl" style={{ "--i": 1 } as React.CSSProperties}>
        {title}
      </h1>
      <p className="lead rise mt-6" style={{ "--i": 2 } as React.CSSProperties}>
        {lead}
      </p>
      {children ? (
        <div className="rise mt-8" style={{ "--i": 3 } as React.CSSProperties}>
          {children}
        </div>
      ) : null}
    </section>
  );
}

export function SectionHead({
  eyebrow,
  title,
  lead,
}: {
  eyebrow: string;
  title: React.ReactNode;
  lead?: React.ReactNode;
}) {
  return (
    <div className="reveal max-w-3xl">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="h-xl mt-4">{title}</h2>
      {lead ? <p className="lead mt-5">{lead}</p> : null}
    </div>
  );
}

export function CtaBand({
  title = (
    <>
      See what it would fix on <span className="mark">your</span> site.
    </>
  ),
  lead = "Enter your address. The audit is free and needs no account.",
}: {
  title?: React.ReactNode;
  lead?: string;
}) {
  return (
    <section className="on-ink">
      <div className="wrap py-20 sm:py-28">
        <h2 className="h-xl max-w-3xl">{title}</h2>
        <p className="lead mt-5">{lead}</p>
        <div className="mt-8">
          <AuditStartForm tone="ink" />
        </div>
      </div>
    </section>
  );
}

export type QA = { q: string; a: string };

export function Faq({ items, withSchema = true }: { items: QA[]; withSchema?: boolean }) {
  return (
    <div className="faq">
      {withSchema ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={ld({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: items.map((i) => ({
              "@type": "Question",
              name: i.q,
              acceptedAnswer: { "@type": "Answer", text: i.a },
            })),
          })}
        />
      ) : null}
      {items.map((i) => (
        <details key={i.q}>
          <summary>{i.q}</summary>
          <div>
            <p>{i.a}</p>
          </div>
        </details>
      ))}
    </div>
  );
}

export function AuditLink({ children = "Run a free audit" }: { children?: React.ReactNode }) {
  return (
    <Link href={AUDIT_PATH} className="btn btn-ink">
      {children} <span aria-hidden="true">→</span>
    </Link>
  );
}

/** The three change tiers. Shared by home and features. */
export const TIERS = [
  {
    tag: "tag-auto",
    label: "Does it itself",
    items: [
      "Page titles and meta descriptions",
      "Image alt text",
      "Schema markup",
      "Internal links",
      "Canonical fixes",
      "AI crawler rules and llms.txt",
    ],
  },
  {
    tag: "tag-ask",
    label: "Asks you first",
    items: [
      "New pages",
      "Rewrites of page content",
      "Redirects",
      "Hiding a page from search",
      "URL changes",
      "Anything on a page you’ve protected",
    ],
  },
  {
    tag: "tag-never",
    label: "Never touches",
    items: [
      "Deleting your content",
      "Prices and product data",
      "Your theme or site code",
      "Publishing in bulk",
    ],
  },
] as const;

export function TierGrid() {
  return (
    <div className="grid gap-px overflow-hidden rounded-[14px] border border-line-dark bg-line-dark md:grid-cols-3">
      {TIERS.map((t) => (
        <div key={t.label} className="bg-ink p-6 sm:p-8">
          <span className={`tag ${t.tag}`}>{t.label}</span>
          <ul className="mt-6 space-y-3 text-[0.9375rem] text-paper/90">
            {t.items.map((i) => (
              <li key={i} className="flex gap-3">
                <span className="mono mt-0.5 text-mute-dark" aria-hidden="true">
                  —
                </span>
                {i}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
