import type { PlanConfig } from "./types";

/** Mirrors supabase/seed.sql — runtime loads from DB in production. */
export const DEFAULT_PLANS: PlanConfig[] = [
  { id: "starter", name: "Starter", limits: { sites: 1, changes_per_week: 10 } },
  { id: "growth", name: "Growth", limits: { sites: 3, changes_per_week: 40 } },
  { id: "pro", name: "Pro", limits: { sites: 10, changes_per_week: 120 } },
  { id: "agency", name: "Agency", limits: { sites: 50, changes_per_week: 500 } },
];

export function planById(id: string): PlanConfig | undefined {
  return DEFAULT_PLANS.find((p) => p.id === id);
}
