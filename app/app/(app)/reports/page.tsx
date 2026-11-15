export default function ReportsPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Reports</h1>
      <p className="text-zinc-600">
        Weekly agent reports appear here. Sites without a write connector use <strong>report mode</strong> — audit + fix
        bundle only.
      </p>
      <p className="text-sm text-zinc-500">
        Free marketing scan: <a className="text-emerald-700 underline" href="/scan">/scan</a>
      </p>
    </div>
  );
}
