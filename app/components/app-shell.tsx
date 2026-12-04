import Link from "next/link";
import { UserButton } from "@clerk/nextjs";

const nav = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/onboarding", label: "Onboarding" },
  { href: "/approvals", label: "Approvals" },
  { href: "/changes", label: "Changes" },
  { href: "/reports", label: "Reports" },
  { href: "/preview", label: "Preview changes" },
  { href: "/citations", label: "Citations" },
  { href: "/alerts", label: "Alerts" },
  { href: "/settings", label: "Settings" },
  { href: "/notifications", label: "Notifications" },
  { href: "/team", label: "Team" },
  { href: "/billing", label: "Billing" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-frame flex min-h-full min-w-0 flex-1 bg-paper text-ink">
      <aside className="hidden w-60 shrink-0 border-r border-line bg-paper-deep p-4 md:block">
        <Link href="/" className="mb-8 flex items-center gap-2 px-2 text-sm font-semibold text-ink">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-lime text-xs font-bold text-ink">
            R
          </span>
          Rankra
        </Link>
        <nav className="flex flex-col gap-0.5 text-sm text-ink-2">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-lg px-2.5 py-2 font-medium transition hover:bg-paper hover:text-ink"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-line bg-card/90 px-4 py-3 backdrop-blur-sm">
          <Link href="/dashboard" className="text-sm font-semibold text-ink md:hidden">
            Rankra
          </Link>
          <UserButton />
        </header>
        <nav className="flex min-w-0 gap-1 overflow-x-auto whitespace-nowrap border-b border-line bg-card px-3 py-2 text-sm text-ink-2 md:hidden">
          {nav.map((item) => <Link key={item.href} href={item.href} className="shrink-0 rounded-full px-3 py-2 font-medium hover:bg-paper-deep hover:text-ink">{item.label}</Link>)}
        </nav>
        <main className="app-main min-w-0 flex-1 p-4 sm:p-6 md:p-8">{children}</main>
      </div>
    </div>
  );
}
