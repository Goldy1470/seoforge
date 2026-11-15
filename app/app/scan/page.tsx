import { FreeScanForm } from "@/components/free-scan-form";

export default function ScanPage() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-3xl font-semibold">Free SEO scan</h1>
      <p className="mt-2 text-zinc-600">
        Full rubric audit with copy-paste fixes and a downloadable bundle. No live crawl in CI — paste HTML on staging.
      </p>
      <div className="mt-8">
        <FreeScanForm />
      </div>
    </main>
  );
}
