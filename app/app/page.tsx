import Link from "next/link";

export default function HomePage() {
  return (
    <main className="mx-auto flex max-w-3xl flex-1 flex-col justify-center gap-8 px-6 py-20">
      <div>
        <p className="text-sm font-medium text-emerald-700">Rankra</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">AI SEO that does the work</h1>
        <p className="mt-4 text-lg text-zinc-600">
          Weekly agent with guardrails: safe fixes on AUTO, drafts on bigger changes, undo always available.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link href="/sign-up" className="rounded-lg bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white">
          Start free scan
        </Link>
        <Link href="/sign-in" className="rounded-lg border border-zinc-300 px-5 py-2.5 text-sm font-medium">
          Sign in
        </Link>
      </div>
    </main>
  );
}
