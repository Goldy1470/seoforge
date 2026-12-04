import type { GuardrailContext, GuardrailDecision, RiskTier } from "./types";

const AUTO_ALLOWED: RiskTier[] = ["AUTO"];
const LOW_AUTO: RiskTier[] = ["AUTO"];

export function resolveTier(requested: RiskTier, ctx: GuardrailContext): GuardrailDecision {
  if (ctx.killSwitch) return { allowed: false, reason: "Kill switch active", effectiveTier: "NEVER" };
  if (requested === "NEVER") return { allowed: false, reason: "Change type not permitted", effectiveTier: "NEVER" };
  if (ctx.changesApplied >= ctx.maxChangesPerRun) {
    return { allowed: false, reason: "Max changes per run", effectiveTier: requested };
  }
  let effective = requested;
  if (ctx.autonomy === "approve_all" && requested === "AUTO") effective = "APPROVAL";
  if (ctx.autonomy === "auto_low" && !LOW_AUTO.includes(requested)) effective = "APPROVAL";
  if (ctx.autonomy === "auto_all_auto" && AUTO_ALLOWED.includes(requested)) effective = "AUTO";
  if (ctx.dryRun) return { allowed: true, reason: "Dry run", effectiveTier: effective };
  if (effective === "APPROVAL") return { allowed: true, reason: "Requires approval", effectiveTier: "APPROVAL" };
  if (effective === "AUTO") return { allowed: true, effectiveTier: "AUTO" };
  return { allowed: false, reason: "Not allowed", effectiveTier: effective };
}

export function isProtectedPath(path: string, protectedPaths: string[]): boolean {
  const p = path.replace(/\/$/, "") || "/";
  return protectedPaths.some((raw) => {
    const x = raw.trim().replace(/\/$/, "") || "/";
    if (x.includes("*")) return new RegExp(`^${x.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}(?:/|$)`).test(p);
    return p === x || p.startsWith(`${x}/`);
  });
}
