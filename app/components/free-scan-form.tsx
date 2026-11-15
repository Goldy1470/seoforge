"use client";

import { useState } from "react";

export function FreeScanForm() {
  const [url, setUrl] = useState("");
  const [email, setEmail] = useState("");
  const [score, setScore] = useState<string | null>(null);
  const [platform, setPlatform] = useState<string | null>(null);
  const [fixes, setFixes] = useState<{ label: string; recommendation: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runScan() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/report/audit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url, email: email || undefined }),
      });
      if (!res.ok) throw new Error("scan failed");
      const json = (await res.json()) as {
        rubricScore: number | null;
        platform: string;
        fixes: { label: string; recommendation: string }[];
      };
      setScore(json.rubricScore == null ? "n/a" : `${(json.rubricScore * 100).toFixed(1)}%`);
      setPlatform(json.platform);
      setFixes(json.fixes.slice(0, 8));
    } catch {
      setError("Could not run scan.");
    } finally {
      setLoading(false);
    }
  }

  async function downloadBundle() {
    const res = await fetch("/api/report/bundle", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const json = (await res.json()) as { files: Record<string, string> };
    for (const [name, content] of Object.entries(json.files)) {
      const blob = new Blob([content], { type: "text/plain" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      URL.revokeObjectURL(a.href);
    }
  }

  return (
    <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-6">
      <label className="block text-sm font-medium">Site URL</label>
      <input
        className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://example.com"
      />
      <label className="block text-sm font-medium">Email (optional)</label>
      <input
        className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="you@company.com"
      />
      <button
        type="button"
        disabled={loading || !url}
        onClick={runScan}
        className="rounded-lg bg-zinc-900 px-4 py-2 text-sm text-white disabled:opacity-50"
      >
        {loading ? "Scanning…" : "Run scan"}
      </button>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {score ? (
        <div className="border-t border-zinc-100 pt-4 text-sm">
          <p>
            Score: <strong>{score}</strong> · Platform: <strong>{platform}</strong>
          </p>
          <ul className="mt-2 list-disc pl-5">
            {fixes.map((f) => (
              <li key={f.label}>
                {f.label}: {f.recommendation}
              </li>
            ))}
          </ul>
          <button type="button" onClick={downloadBundle} className="mt-4 text-sm font-medium text-emerald-700">
            Download fix bundle
          </button>
        </div>
      ) : null}
    </div>
  );
}
