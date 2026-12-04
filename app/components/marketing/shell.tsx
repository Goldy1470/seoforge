import Link from "next/link";
import { AUDIT_PATH, NAV, SITE } from "@/lib/site";
import { RankraMark } from "./brand";

export function Logo({ className = "", inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <Link href="/" className={`logo inline-flex items-center gap-2.5 ${className}`} aria-label={`${SITE.name} home`}>
      <RankraMark inverted={inverted} />
      <span className="font-serif text-[1.7rem] leading-none tracking-[-0.015em]">{SITE.name}</span>
    </Link>
  );
}

const FOOTER = [
  {
    title: "Product",
    links: [
      { href: "/features", label: "How it works" },
      { href: "/technical-seo", label: "Technical SEO" },
      { href: "/geo-optimization", label: "AI search visibility" },
      { href: "/integrations", label: "Integrations" },
      { href: "/pricing", label: "Pricing" },
    ],
  },
  {
    title: "Get started",
    links: [
      { href: AUDIT_PATH, label: "Free SEO audit" },
      { href: "/sign-up", label: "Create account" },
      { href: "/sign-in", label: "Sign in" },
    ],
  },
];

export function MarketingShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mkt flex min-h-full flex-1 flex-col">
      <a href="#main" className="skip-link">
        Skip to content
      </a>

      <header className="site-header sticky top-0 z-40 border-b border-line bg-paper/92 backdrop-blur-sm">
        <div className="wrap flex h-16 items-center justify-between gap-6">
          <Logo />
          <nav className="hidden items-center gap-7 text-[0.9375rem] text-ink-2 lg:flex" aria-label="Primary">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="transition-colors hover:text-ink">
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/sign-in" className="hidden px-3 text-[0.9375rem] text-ink-2 hover:text-ink sm:inline">
              Sign in
            </Link>
            <Link href={AUDIT_PATH} className="btn btn-ink btn-sm">
              Free audit
            </Link>
            <details className="group relative lg:hidden">
              <summary
                className="flex size-9 cursor-pointer list-none items-center justify-center rounded-full border border-line [&::-webkit-details-marker]:hidden"
                aria-label="Menu"
              >
                <svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true">
                  <path d="M0 1h16M0 6h16M0 11h16" stroke="currentColor" strokeWidth="1.5" />
                </svg>
              </summary>
              <nav
                className="sheet sheet-shadow absolute right-0 top-11 flex w-60 flex-col p-2 text-[0.9375rem]"
                aria-label="Mobile"
              >
                {NAV.map((n) => (
                  <Link key={n.href} href={n.href} className="rounded-lg px-3 py-2.5 hover:bg-paper-deep">
                    {n.label}
                  </Link>
                ))}
                <Link href="/sign-in" className="rounded-lg px-3 py-2.5 hover:bg-paper-deep sm:hidden">
                  Sign in
                </Link>
              </nav>
            </details>
          </div>
        </div>
      </header>

      <main id="main" className="flex-1">
        {children}
      </main>

      <footer className="on-ink">
        <div className="wrap grid gap-12 py-16 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <Logo className="text-paper" inverted />
            <p className="mt-5 max-w-xs text-[0.9375rem] text-mute-dark">
              An SEO agent that does the work every week, asks before big changes, and shows you what moved.
            </p>
          </div>
          {FOOTER.map((col) => (
            <nav key={col.title} aria-label={col.title}>
              <p className="eyebrow">{col.title}</p>
              <ul className="mt-4 space-y-2.5 text-[0.9375rem]">
                {col.links.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="text-paper/85 hover:text-lime">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="wrap rule flex flex-wrap items-center justify-between gap-3 py-6 text-[0.8125rem] text-mute-dark">
          <p>© 2026 {SITE.name}</p>
          <p className="mono">No guaranteed rankings. Just the work, and the receipts.</p>
        </div>
      </footer>
    </div>
  );
}
