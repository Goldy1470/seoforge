"use client";

import { useState } from "react";

export function TeamInviteForm() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function invite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/team/invitations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ emailAddress: email }),
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Could not send invitation.");
      setEmail("");
      setMessage("Invitation sent.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not send invitation.");
    } finally {
      setBusy(false);
    }
  }
  return <form onSubmit={invite} className="flex flex-wrap gap-2">
    <label className="sr-only" htmlFor="team-invite-email">Teammate email</label>
    <input id="team-invite-email" required type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="teammate@example.com" className="min-w-60 rounded-lg border border-zinc-300 px-3 py-2 text-sm" />
    <button type="submit" disabled={busy} className="rounded-lg bg-zinc-900 px-3 py-2 text-sm text-white disabled:opacity-50">{busy ? "Sending…" : "Invite teammate"}</button>
    {message ? <p aria-live="polite" className="w-full text-sm text-zinc-600">{message}</p> : null}
  </form>;
}
