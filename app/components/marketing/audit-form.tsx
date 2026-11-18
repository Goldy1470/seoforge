"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { GATE_FREE_FIXES } from "@/lib/experiments";
import { getVisitorId, track, useVariant } from "@/lib/experiments/client";

const EXP = "audit_paywall" as const;
/** Module-level so remounts during hydration cannot double-count an exposure. */
const exposedUrls = new Set<string>();

type Fix = {
  label: string;
  status: "warn" | "fail";
  recommendation: string;
  copyPaste?: string;
  clickPath?: string;
};

type Result = {
  url: string;
  platform: string;
  rubricScore: number | null;
  fixes: Fix[];
  agentAvailable: boolean;
};

const PLATFORM_LABEL: Record<string, string> = {
  wordpress: "WordPress",
  shopify: "Shopify",
  webflow: "Webflow",
  wix: "Wix",
  squarespace: "Squarespace",
};

function normalize(raw: string): string | null {
  const v = raw.trim();
  if (!v || !v.includes(".")) return null;
  return /^https?:\/\//i.test(v) ? v : `https://${v}`;
}

export function AuditForm() {
  const id = useId();
  const fromQuery = useSearchParams().get("url") ?? "";
  const [url, setUrl] = useState(fromQuery);
  const initial = normalize(fromQuery);
  const [loading, setLoading] = useState(Boolean(initial));
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [bundleBusy, setBundleBusy] = useState(false);
  const started = useRef(false);
  const variant = useVariant(EXP);

  /** Runs the audit. Only touches state after the request settles. */
  async function execute(clean: string) {
    try {
      const res = await fetch("/api/report/audit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: clean }),
      });
      const json = (await res.json()) as Result & { error?: string };
      if (!res.ok) throw new Error(json.error ?? "The audit failed. Try again in a moment.");
      setResult(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The audit failed. Try again in a moment.");
    } finally {
      setLoading(false);
    }
  }

  function run(target: string) {
    const clean = normalize(target);
    if (!clean) {
      setError("Enter your website address, like yourwebsite.com");
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    void execute(clean);
  }

  // Arriving from an "enter your site" form elsewhere: start straight away.
  useEffect(() => {
    if (started.current || !initial) return;
    started.current = true;
    void execute(initial);
  }, [initial]);

  // Count one exposure per audited URL, once the visitor's variant is known.
  useEffect(() => {
    if (!result || !variant || exposedUrls.has(result.url)) return;
    exposedUrls.add(result.url);
    track(EXP, variant, "exposure", { fixes: result.fixes.length, platform: result.platform });
  }, [result, variant]);

  async function downloadBundle() {
    if (!result) return;
    if (variant) track(EXP, variant, "bundle_click");
    setBundleBusy(true);
    try {
      const res = await fetch("/api/report/bundle", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: result.url }),
      });
      if (!res.ok) throw new Error();
      const json = (await res.json()) as { files: Record<string, string> };
      for (const [name, content] of Object.entries(json.files)) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([content], { type: "text/plain" }));
        a.download = name;
        a.click();
        URL.revokeObjectURL(a.href);
      }
    } catch {
      setError("Could not prepare the fix files. Try again in a moment.");
    } finally {
      setBundleBusy(false);
    }
  }

  const score = result?.rubricScore == null ? null : Math.round(result.rubricScore * 100);
  const platform = result ? (PLATFORM_LABEL[result.platform] ?? null) : null;
  const gated = variant === "gate" && (result?.fixes.length ?? 0) > GATE_FREE_FIXES;
  const lockedCount = gated && result ? result.fixes.length - GATE_FREE_FIXES : 0;
  const signupHref = `/sign-up?from=audit${variant ? `&v=${variant}` : ""}${result ? `&url=${encodeURIComponent(result.url)}&visitor=${encodeURIComponent(getVisitorId())}` : ""}`;
  const onSignup = () => {
    if (variant) track(EXP, variant, "signup_click");
  };

  return (
    <div>
      <form
        className="sheet sheet-shadow p-6 sm:p-8"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          run(url);
        }}
      >
        <label htmlFor={`${id}-url`} className="mb-2 block text-sm font-medium">
          Website address
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            id={`${id}-url`}
            className="field sm:flex-1"
            type="text"
            inputMode="url"
            autoComplete="url"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="yourwebsite.com"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <button type="submit" className="btn btn-ink min-h-[3.25rem] px-7" disabled={loading} aria-busy={loading}>
            {loading ? "Reading your site…" : "Run the audit"}
          </button>
        </div>
        <p role="status" aria-live="polite" className="mt-3 min-h-5 text-sm text-rust">
          {error}
        </p>
      </form>

      {result ? (
        <section className="mt-10" aria-label="Audit result">
          <div className="grid gap-px overflow-hidden rounded-[14px] border border-line bg-line sm:grid-cols-3">
            <div className="bg-card p-6">
              <p className="eyebrow">Score</p>
              <p className="mt-2 font-serif text-6xl leading-none">
                {score ?? "n/a"}
                {score != null ? <span className="text-2xl text-mute"> / 100</span> : null}
              </p>
            </div>
            <div className="bg-card p-6">
              <p className="eyebrow">Things to fix</p>
              <p className="mt-2 font-serif text-6xl leading-none">{result.fixes.length}</p>
            </div>
            <div className="bg-card p-6">
              <p className="eyebrow">Platform</p>
              <p className="mt-2 font-serif text-4xl leading-tight">{platform ?? "Not detected"}</p>
            </div>
          </div>
          <p className="mono mt-3 text-mute">Checked the page at {result.url}</p>

          {result.fixes.length ? (
            <ol className="mt-8">
              {result.fixes.map((f, i) => (
                <li key={`${f.label}-${i}`} className="grid gap-3 border-t border-line py-5 sm:grid-cols-[2.5rem_1fr]">
                  <span className="mono text-mute">{String(i + 1).padStart(2, "0")}</span>
                  <div>
                    <div className="flex flex-wrap items-center gap-3">
                      <h3 className="font-medium">{f.label}</h3>
                      <span className={`tag ${f.status === "fail" ? "tag-never" : "tag-ask"}`}>
                        {f.status === "fail" ? "Missing" : "Needs work"}
                      </span>
                    </div>
                    {gated && i >= GATE_FREE_FIXES ? (
                      <p className="mono mt-1.5 text-mute">How to fix it: in your free account</p>
                    ) : (
                      <>
                        <p className="mt-1.5 max-w-2xl text-[0.9375rem] text-ink-2">{f.recommendation}</p>
                        {f.clickPath ? <p className="mono mt-2 text-mute">Where: {f.clickPath}</p> : null}
                        {f.copyPaste ? (
                          <span className="diff-add mt-2 max-w-2xl overflow-x-auto whitespace-pre">{f.copyPaste}</span>
                        ) : null}
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-8 text-ink-2">This page passed every check we could run on it.</p>
          )}

          <div className="on-ink mt-8 flex flex-wrap items-center justify-between gap-6 rounded-[14px] p-6 sm:p-8">
            <div className="max-w-xl">
              <p className="font-serif text-3xl leading-tight">
                {gated
                  ? `See how to fix the other ${lockedCount}.`
                  : result.agentAvailable && platform
                    ? `Rankra can make these changes on ${platform} for you.`
                    : "Want the fixes as files?"}
              </p>
              <p className="mt-2 text-[0.9375rem] text-mute-dark">
                {gated
                  ? "Create a free account to get every fix with the exact text to paste in, plus the fix files. No card needed."
                  : result.agentAvailable
                    ? "Connect your site and it starts in preview mode: you see every change before anything is written."
                    : "Download the corrected robots.txt, llms.txt, schema and titles, with instructions."}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              {gated ? (
                <Link href={signupHref} className="btn btn-lime" onClick={onSignup}>
                  Create free account
                </Link>
              ) : (
                <>
                  {result.agentAvailable ? (
                    <Link href={signupHref} className="btn btn-lime" onClick={onSignup}>
                      Connect my site
                    </Link>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-line"
                    onClick={() => void downloadBundle()}
                    disabled={bundleBusy}
                  >
                    {bundleBusy ? "Preparing…" : "Download fix files"}
                  </button>
                </>
              )}
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
