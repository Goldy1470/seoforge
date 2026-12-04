"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { AUDIT_PATH } from "@/lib/site";

/** One-field "enter your site" form that hands the URL to the audit page. */
export function AuditStartForm({ tone = "paper", cta = "Audit my site" }: { tone?: "paper" | "ink"; cta?: string }) {
  const router = useRouter();
  const id = useId();
  const [value, setValue] = useState("");
  const [error, setError] = useState(false);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const raw = value.trim();
    if (!raw || !raw.includes(".")) {
      setError(true);
      return;
    }
    const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    router.push(`${AUDIT_PATH}?url=${encodeURIComponent(url)}`);
  }

  return (
    <form onSubmit={submit} noValidate className="w-full max-w-xl">
      <label htmlFor={id} className="sr-only">
        Your website address
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id={id}
          className="field sm:flex-1"
          type="text"
          inputMode="url"
          autoComplete="url"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="yourwebsite.com"
          value={value}
          aria-invalid={error}
          aria-describedby={error ? `${id}-err` : undefined}
          onChange={(e) => {
            setValue(e.target.value);
            setError(false);
          }}
        />
        <button type="submit" className={`btn min-h-[3.25rem] px-6 ${tone === "ink" ? "btn-lime" : "btn-ink"}`}>
          {cta}
          <span aria-hidden="true">→</span>
        </button>
      </div>
      <p
        id={`${id}-err`}
        role="alert"
        className={`mt-2 min-h-5 text-sm ${tone === "ink" ? "text-lime" : "text-rust"}`}
      >
        {error ? "Enter your website address, like yourwebsite.com" : ""}
      </p>
    </form>
  );
}
