import aiSources from "@/lib/core/data/ai_sources.json";
import type { GoogleAnalytics, Ga4ReportRow } from "@/lib/tools/google/types";
import { buildGscDateWindows } from "@/lib/agent/observe";

export type Ga4TrafficKind = "organic_search" | "ai_referral" | "other";
const AI_HOSTS = aiSources.sources.flatMap((source) => source.hosts.map((host) => host.toLowerCase()));

export function classifyGa4Referral(source: string, medium: string, channel = ""): Ga4TrafficKind {
  if (/organic search/i.test(channel) || /(^|\/)organic(\/|$)/i.test(medium)) return "organic_search";
  const candidate = source.toLowerCase().replace(/^www\./, "").split("/")[0] ?? "";
  if (AI_HOSTS.some((host) => candidate === host || candidate.endsWith(`.${host}`)) || /\b(ai|assistant|chatgpt|perplexity|claude|gemini)\b/i.test(medium)) return "ai_referral";
  return "other";
}

export type Ga4ConversionSummary = { current: number | null; previous: number | null; events: string[]; currentSessions: number; previousSessions: number;
  landingPages: { page: string; current: number | null; previous: number | null; currentSessions: number; previousSessions: number }[] };
function totals(trafficRows: Ga4ReportRow[], eventRows: Ga4ReportRow[], events: string[]) {
  let conversions = 0; let sessions = 0;
  const byPage = new Map<string, { conversions: number; sessions: number }>();
  for (const row of trafficRows) {
    const page = String(row.landingPagePlusQueryString ?? "(not set)");
    const kind = classifyGa4Referral(String(row.sessionSource ?? ""), String(row.sessionMedium ?? ""), String(row.sessionDefaultChannelGroup ?? ""));
    if (kind === "organic_search" || kind === "ai_referral") {
      const pageTotals = byPage.get(page) ?? { conversions: 0, sessions: 0 };
      const rowSessions = Number(row.sessions ?? 0);
      pageTotals.sessions += rowSessions; sessions += rowSessions;
      byPage.set(page, pageTotals);
    }
  }
  for (const row of eventRows) {
    const event = String(row.eventName ?? ""); const page = String(row.landingPagePlusQueryString ?? "(not set)");
    const kind = classifyGa4Referral(String(row.sessionSource ?? ""), String(row.sessionMedium ?? ""), String(row.sessionDefaultChannelGroup ?? ""));
    if (!events.includes(event) || (kind !== "organic_search" && kind !== "ai_referral")) continue;
    const count = Number(row.eventCount ?? 0); conversions += count;
    const pageTotals = byPage.get(page) ?? { conversions: 0, sessions: 0 }; pageTotals.conversions += count; byPage.set(page, pageTotals);
  }
  return { conversions, sessions, byPage };
}

export async function readGa4Conversions(input: { analytics: GoogleAnalytics; orgId: string; propertyId: string; events: string[]; now?: Date; minSessions?: number }): Promise<Ga4ConversionSummary> {
  const events = [...new Set(input.events.map((value) => value.trim()).filter(Boolean))].slice(0, 3);
  if (!/^\d{4,20}$/.test(input.propertyId) || !events.length) return { current: null, previous: null, events, currentSessions: 0, previousSessions: 0, landingPages: [] };
  const windows = buildGscDateWindows(input.now);
  const read = async (range: { startDate: string; endDate: string }) => Promise.all([
    input.analytics.runReport({ propertyId: input.propertyId, dateRanges: [range], dimensions: ["landingPagePlusQueryString", "sessionSource", "sessionMedium", "sessionDefaultChannelGroup"], metrics: ["sessions"] }, { orgId: input.orgId }),
    input.analytics.runReport({ propertyId: input.propertyId, dateRanges: [range], dimensions: ["landingPagePlusQueryString", "eventName", "sessionSource", "sessionMedium", "sessionDefaultChannelGroup"], metrics: ["eventCount"] }, { orgId: input.orgId }),
  ]);
  const [[currentTraffic, currentEvents], [previousTraffic, previousEvents]] = await Promise.all([read(windows.current), read(windows.previous)]);
  const current = totals(currentTraffic, currentEvents, events); const previous = totals(previousTraffic, previousEvents, events);
  const min = input.minSessions ?? 10;
  const landingPages = [...new Set([...current.byPage.keys(), ...previous.byPage.keys()])].sort().map((page) => {
    const cur = current.byPage.get(page) ?? { conversions: 0, sessions: 0 };
    const prev = previous.byPage.get(page) ?? { conversions: 0, sessions: 0 };
    return { page, current: cur.sessions >= min ? cur.conversions : null, previous: prev.sessions >= min ? prev.conversions : null,
      currentSessions: cur.sessions, previousSessions: prev.sessions };
  });
  return { current: current.sessions >= min ? current.conversions : null, previous: previous.sessions >= min ? previous.conversions : null,
    events, currentSessions: current.sessions, previousSessions: previous.sessions, landingPages };
}

export function formatGa4ConversionLine(input: { summary: Ga4ConversionSummary; eventLabels?: Record<string, string>; connected: boolean }): string {
  if (!input.connected) return "GA4 isn't connected yet. Connect Google Analytics to see organic and AI referral conversions.";
  if (!input.summary.events.length) return "GA4 is connected, but no key events are selected yet.";
  if (input.summary.current === null || input.summary.previous === null) return "GA4 conversion movement is hidden because one reporting window has too little traffic to measure reliably.";
  const label = input.eventLabels?.[input.summary.events[0]!] ?? input.summary.events[0]!;
  const pageLines = input.summary.landingPages.filter((page) => page.current !== null && page.previous !== null).slice(0, 5)
    .map((page) => `${page.page}: ${page.previous} → ${page.current}`);
  return `Visitors from search and AI referrals who completed ${label}: ${input.summary.previous} → ${input.summary.current} (week before vs week after; movement, not proof Rankra caused it).${pageLines.length ? ` By landing page: ${pageLines.join("; ")}.` : ""}`;
}
