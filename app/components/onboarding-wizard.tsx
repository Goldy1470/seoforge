"use client";

import { useState } from "react";
import { ONBOARDING_STEPS, type OnboardingDraft } from "@/lib/onboarding/steps";

const defaultDraft: OnboardingDraft = {
  url: "",
  platform: null,
  autonomy: "auto_low",
  protectedPaths: "",
  dryRun: true,
};

export function OnboardingWizard() {
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<OnboardingDraft>(defaultDraft);
  const [baseline, setBaseline] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function detect() {
    setLoading(true);
    try {
      const res = await fetch("/api/onboarding/detect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: draft.url }),
      });
      const json = (await res.json()) as { platform: string };
      setDraft((d) => ({ ...d, platform: json.platform as OnboardingDraft["platform"] }));
      setStep(1);
    } finally {
      setLoading(false);
    }
  }

  async function runBaseline() {
    setLoading(true);
    try {
      const res = await fetch("/api/onboarding/baseline", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: draft.url }),
      });
      const json = (await res.json()) as { summary: string };
      setBaseline(json.summary);
      setStep(ONBOARDING_STEPS.length - 1);
    } finally {
      setLoading(false);
    }
  }

  const current = ONBOARDING_STEPS[step];

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
        Step {step + 1} of {ONBOARDING_STEPS.length} — {current.title}
      </p>
      <p className="mt-2 text-sm text-zinc-600">{current.description}</p>

      {step === 0 && (
        <div className="mt-4 space-y-3">
          <input
            className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
            placeholder="https://your-site.com"
            value={draft.url}
            onChange={(e) => setDraft({ ...draft, url: e.target.value })}
          />
          <button
            type="button"
            disabled={!draft.url || loading}
            onClick={detect}
            className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Detect platform
          </button>
        </div>
      )}

      {step === 1 && (
        <div className="mt-4 text-sm">
          <p>
            Detected: <strong>{draft.platform}</strong>
          </p>
          <p className="mt-2 text-zinc-600">{current.connectHint(draft.platform)}</p>
          <button type="button" className="mt-4 rounded-lg border px-4 py-2 text-sm" onClick={() => setStep(2)}>
            I connected the site
          </button>
        </div>
      )}

      {step === 2 && (
        <div className="mt-4 space-y-2 text-sm text-zinc-600">
          <p>Connect Search Console and GA4 via Composio (OAuth). Coming in settings after first save.</p>
          <button type="button" className="rounded-lg border px-4 py-2 text-sm" onClick={() => setStep(3)}>
            Continue
          </button>
        </div>
      )}

      {step === 3 && (
        <div className="mt-4 space-y-3 text-sm">
          <label className="block">
            Autonomy
            <select
              className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2"
              value={draft.autonomy}
              onChange={(e) => setDraft({ ...draft, autonomy: e.target.value as OnboardingDraft["autonomy"] })}
            >
              <option value="approve_all">Approve everything</option>
              <option value="auto_low">Auto low-risk only</option>
              <option value="auto_all_auto">Auto all AUTO tier</option>
            </select>
          </label>
          <label className="block">
            Protected paths (one per line)
            <textarea
              className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2"
              rows={3}
              value={draft.protectedPaths}
              onChange={(e) => setDraft({ ...draft, protectedPaths: e.target.value })}
            />
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={draft.dryRun}
              onChange={(e) => setDraft({ ...draft, dryRun: e.target.checked })}
            />
            Dry-run (recommended)
          </label>
          <button type="button" className="rounded-lg bg-zinc-900 px-4 py-2 text-sm text-white" onClick={() => setStep(4)}>
            Save guardrails
          </button>
        </div>
      )}

      {step === 4 && (
        <div className="mt-4 space-y-3">
          <button
            type="button"
            disabled={loading}
            onClick={runBaseline}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Run baseline audit
          </button>
          {baseline && (
            <pre className="whitespace-pre-wrap rounded-lg bg-zinc-100 p-3 text-xs">{baseline}</pre>
          )}
        </div>
      )}
    </div>
  );
}
