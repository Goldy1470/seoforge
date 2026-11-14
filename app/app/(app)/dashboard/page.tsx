export default function DashboardPage() {
  const cards = [
    { label: "AEO score", value: "72%", hint: "34 deterministic rubric signals" },
    { label: "This week", value: "3 changes", hint: "1 draft awaiting approval" },
    { label: "GSC clicks", value: "+12%", hint: "7-day window, not causation" },
  ];
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <div className="grid gap-4 md:grid-cols-3">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl border border-zinc-200 bg-white p-4">
            <p className="text-sm text-zinc-500">{c.label}</p>
            <p className="mt-1 text-2xl font-semibold">{c.value}</p>
            <p className="mt-2 text-xs text-zinc-500">{c.hint}</p>
          </div>
        ))}
      </div>
      <section className="rounded-xl border border-zinc-200 bg-white p-4">
        <h2 className="font-medium">Recent changes</h2>
        <p className="mt-2 text-sm text-zinc-600">Finish onboarding to see undo history.</p>
      </section>
    </div>
  );
}
