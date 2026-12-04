"use client";

import { useState } from "react";

type Property = { propertyId: string; displayName: string };

export function Ga4EventPicker(props: { siteId: string; propertyId: string; selected: string[] }) {
  const [propertyId, setPropertyId] = useState(props.propertyId);
  const [events, setEvents] = useState<string[]>(props.selected);
  const [properties, setProperties] = useState<Property[]>([]);
  const [available, setAvailable] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  async function loadProperties() {
    setLoading(true); setMessage("");
    try {
      const response = await fetch(`/api/onboarding/ga4/properties?siteId=${encodeURIComponent(props.siteId)}`);
      const data = await response.json() as { properties?: Property[]; error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not load properties.");
      const rows = data.properties ?? [];
      setProperties(rows);
      if (!rows.length) setMessage("No Analytics properties are available to this Google account.");
      else if (!rows.some((property) => property.propertyId === propertyId)) { setPropertyId(rows[0]!.propertyId); setEvents([]); setAvailable([]); }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load properties."); }
    finally { setLoading(false); }
  }
  async function loadEvents() {
    setLoading(true); setMessage("");
    try {
      const response = await fetch(`/api/onboarding/ga4/events?siteId=${encodeURIComponent(props.siteId)}&propertyId=${encodeURIComponent(propertyId)}`);
      const data = await response.json() as { events?: string[]; error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not load events.");
      setAvailable(data.events ?? []);
      if (!data.events?.length) setMessage("This property has no key events configured in Google Analytics yet.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load events."); }
    finally { setLoading(false); }
  }
  function toggle(event: string) {
    setEvents((current) => current.includes(event) ? current.filter((value) => value !== event) : current.length < 3 ? [...current, event] : current);
  }
  return <div className="space-y-4">
    <div className="flex flex-wrap gap-3"><button type="button" onClick={loadProperties} disabled={loading} className="btn btn-plain">{loading ? "Loading Analytics…" : "Load Analytics properties"}</button>{properties.length ? <button type="button" onClick={loadEvents} disabled={loading || !/^\d{4,20}$/.test(propertyId)} className="btn btn-plain">Load key events</button> : null}</div>
    {properties.length ? <div><label className="eyebrow" htmlFor="ga4PropertyId">Analytics property</label><select id="ga4PropertyId" name="ga4PropertyId" value={propertyId} onChange={(event) => { setPropertyId(event.target.value); setAvailable([]); setEvents([]); }} className="field mt-2 max-w-xl">{properties.map((property) => <option key={property.propertyId} value={property.propertyId}>{property.displayName} · {property.propertyId}</option>)}</select></div> : <input type="hidden" name="ga4PropertyId" value={propertyId} />}
    <p className="text-xs text-mute">Choose a property from the verified Google account, then select up to three key events configured in that property.</p>
    {message ? <p role="status" className="text-sm text-mute">{message}</p> : null}
    {available.length ? <fieldset className="space-y-2 rounded-lg border border-line p-3"><legend className="px-1 text-sm font-medium">Key events</legend>{available.map((event) => <label key={event} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={events.includes(event)} disabled={!events.includes(event) && events.length >= 3} onChange={() => toggle(event)} /><span>{event}</span></label>)}</fieldset> : null}
    {events.map((event) => <input key={event} type="hidden" name="ga4KeyEvents" value={event} />)}
  </div>;
}
