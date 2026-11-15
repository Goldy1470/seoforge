import Link from "next/link";
import { UserButton } from "@clerk/nextjs";

const nav = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/onboarding", label: "Onboarding" },
  { href: "/approvals", label: "Approvals" },
  { href: "/reports", label: "Reports" },
  { href: "/citations", label: "Citations" },
  { href: "/alerts", label: "Alerts" },
  { href: "/settings", label: "Settings" },
  { href: "/team", label: "Team" },
  { href: "/billing", label: "Billing" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 bg-zinc-50">
      <aside className="hidden w-60 shrink-0 border-r border-zinc-200 bg-white p-4 md:block">
        <Link href="/" className="mb-8 flex items-center gap-2 px-2 text-sm font-semibold text-zinc-900">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-to-br from-emerald-500 to-emerald-700 text-xs font-bold text-white">
            R
          </span>
          Rankra
        </Link>
        <nav className="flex flex-col gap-0.5 text-sm text-zinc-600">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-lg px-2.5 py-2 font-medium transition hover:bg-zinc-100 hover:text-zinc-900"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="flex flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-zinc-200 bg-white/90 px-4 py-3 backdrop-blur-sm">
          <Link href="/dashboard" className="text-sm font-semibold text-zinc-800 md:hidden">
            Rankra
          </Link>
          <UserButton />
        </header>
        <div className="flex-1 p-6 md:p-8">{children}</div>
      </div>
    </div>
  );
}
