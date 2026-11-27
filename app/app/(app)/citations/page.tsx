import { CITATION_ANSWER_LABEL } from "@/lib/citations/anthropic-answer";

export default function CitationsPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">AI citations</h1>
      <p className="text-zinc-600">
        Track buying questions across Google AI Overviews (via data provider) and labeled API answers — not scraped consumer
        chat UIs.
      </p>
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        {CITATION_ANSWER_LABEL}
      </p>
      <p className="text-sm text-zinc-500">Run checks via API <code className="text-xs">POST /api/citations/run</code> (auth required).</p>
    </div>
  );
}
