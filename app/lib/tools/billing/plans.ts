import type { PlanConfig } from "./types";

/** Mirrors supabase seed — production loads from `public.plans`. */
export const DEFAULT_PLANS: PlanConfig[] = [
  {
    id: "starter",
    name: "Starter",
    priceUsd: 59,
    blurb: "One site, kept healthy every week.",
    limits: {
      sites: 1,
      pages_fetched: 200,
      changes_per_week: 10,
      new_drafts_per_month: 4,
      ai_citation_checks_per_month: 20,
      bot_events_per_month: 5_000,
      seats: 2,
    },
  },
  {
    id: "growth",
    name: "Growth",
    priceUsd: 99,
    blurb: "More sites, more changes, more new pages.",
    limits: {
      sites: 3,
      pages_fetched: 600,
      changes_per_week: 40,
      new_drafts_per_month: 15,
      ai_citation_checks_per_month: 80,
      bot_events_per_month: 25_000,
      seats: 5,
    },
  },
  {
    id: "pro",
    name: "Pro",
    priceUsd: 199,
    blurb: "For teams running a portfolio of sites.",
    limits: {
      sites: 10,
      pages_fetched: 2_000,
      changes_per_week: 120,
      new_drafts_per_month: 40,
      ai_citation_checks_per_month: 200,
      bot_events_per_month: 100_000,
      seats: 15,
    },
  },
  {
    id: "agency",
    name: "Agency",
    priceUsd: 399,
    blurb: "Client sites under your own brand.",
    limits: {
      sites: 50,
      pages_fetched: 8_000,
      changes_per_week: 500,
      new_drafts_per_month: 120,
      ai_citation_checks_per_month: 600,
      bot_events_per_month: 500_000,
      seats: 50,
      white_label: true,
    },
  },
];

export function planById(id: string): PlanConfig | undefined {
  return DEFAULT_PLANS.find((p) => p.id === id);
}
