"use client";

import { useState } from "react";

export function BillingCancelButton() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  async function cancel() {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/billing/cancel", { method: "POST" });
      const body = await response.json() as { error?: string; scheduled?: boolean };
      if (!response.ok) throw new Error(body.error ?? "Could not schedule cancellation.");
      setMessage("Cancellation is scheduled for the end of the current billing period.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not schedule cancellation.");
    } finally {
      setBusy(false);
    }
  }
  return <div className="space-y-2">
    <button type="button" disabled={busy} onClick={cancel} className="rounded-lg border border-zinc-300 px-3 py-2 text-sm disabled:opacity-50">
      {busy ? "Scheduling…" : "Cancel plan"}
    </button>
    {message ? <p aria-live="polite" className="text-sm text-zinc-600">{message}</p> : null}
  </div>;
}
