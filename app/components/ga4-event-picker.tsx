"use client";

import { useState } from "react";

export function Ga4EventPicker(props: { propertyId: string; selected: string[] }) {
  const [propertyId, setPropertyId] = useState(props.propertyId);
  const [events, setEvents] = useState<string[]>(props.selected);
  const [available, setAvailable] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  async function loadEvents() {
    setLoading(true); setMessage("");
    try {
      const response = await fetch(`/api/onboarding/ga4/events?propertyId=${encodeURIComponent(propertyId)}`);
      const data = await response.json() as { events?: string[]; error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not load events.");
      setAvailable(data.events ?? []);
      if (!data.events?.length) setMessage("No event names were found in this property's recent reports.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load events."); }
    finally { setLoading(false); }
  }
  function toggle(event: string) {
    setEvents((current) => current.includes(event) ? current.filter((value) => value !== event) : current.length < 3 ? [...current, event] : current);
  }
  return <div className="space-y-4">
    <div><label className="eyebrow" htmlFor="ga4PropertyId">Property ID</label><input id="ga4PropertyId" name="ga4PropertyId" inputMode="numeric" pattern="[0-9]{4,20}" value={propertyId} onChange={(event) => setPropertyId(event.target.value)} placeholder="123456789" className="field mt-2 max-w-sm" /></div>
    <div><button type="button" onClick={loadEvents} disabled={loading || !/^\d{4,20}$/.test(propertyId)} className="btn btn-plain">{loading ? "Loading event names…" : "Load events from GA4"}</button><p className="mt-2 text-xs text-mute">This reads recent event names from the selected property. Choose up to three.</p></div>
    {message ? <p role="status" className="text-sm text-mute">{message}</p> : null}
    {available.length ? <fieldset className="space-y-2 rounded-lg border border-line p-3"><legend className="px-1 text-sm font-medium">Key events</legend>{available.map((event) => <label key={event} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={events.includes(event)} disabled={!events.includes(event) && events.length >= 3} onChange={() => toggle(event)} /><span>{event}</span></label>)}</fieldset> : null}
    {events.map((event) => <input key={event} type="hidden" name="ga4KeyEvents" value={event} />)}
  </div>;
}
