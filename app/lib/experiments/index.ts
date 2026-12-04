/**
 * Minimal A/B testing. Variants are assigned deterministically from a visitor
 * id, so the same visitor always sees the same variant and no server state is
 * needed. Events are stored by POST /api/exp.
 */

export type Experiment = {
  key: string;
  /** Variant name -> weight. Weights are relative and need not sum to 100. */
  variants: Record<string, number>;
};

export const EXPERIMENTS = {
  /**
   * Free audit results: show every fix openly, or show the top fixes and ask
   * for a free account to see the rest.
   */
  audit_paywall: { key: "audit_paywall", variants: { open: 50, gate: 50 } },
} as const satisfies Record<string, Experiment>;

export type ExperimentKey = keyof typeof EXPERIMENTS;

export const EVENT_NAMES = ["exposure", "signup_click", "bundle_click", "signup_completed"] as const;
export type EventName = (typeof EVENT_NAMES)[number];

/** How many fixes the gated variant shows in full. */
export const GATE_FREE_FIXES = 3;

/** FNV-1a, 32 bit. Stable across server and browser. */
export function hash(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function assign(exp: Experiment, visitorId: string): string {
  const entries = Object.entries(exp.variants).filter(([, w]) => w > 0);
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  if (!entries.length || total <= 0) throw new Error(`Experiment ${exp.key} has no variants`);
  let point = hash(`${exp.key}:${visitorId}`) % total;
  for (const [name, weight] of entries) {
    if (point < weight) return name;
    point -= weight;
  }
  return entries[entries.length - 1]![0];
}

export function isVariant(key: string, variant: string): boolean {
  const exp = (EXPERIMENTS as Record<string, Experiment>)[key];
  return Boolean(exp && variant in exp.variants);
}
