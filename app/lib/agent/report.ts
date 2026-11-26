import type { ActResult } from "./act";
import type { AgentPlan } from "./plan-schema";
import type { Observation } from "./observe";
import type { VerifyResult } from "./verify";
import type { PlannerMode } from "./llm";

export function buildWeeklyReport(input: {
  observation: Observation;
  plan: AgentPlan;
  act: ActResult;
  verify: VerifyResult;
  plannerMode?: PlannerMode;
}): string {
  const lines = [
    "Weekly Rankra report",
    `Rubric score snapshot: ${input.observation.rubricScore ?? "n/a"}`,
    `GSC query rows sampled: ${input.observation.gscRows}`,
    `Planned opportunities: ${input.plan.opportunities.length}`,
    `Applied: ${input.act.applied}, drafts: ${input.act.drafts}, skipped: ${input.act.skipped}`,
    `Previews: ${input.act.previews}`,
  ];
  if (input.plannerMode === "rules_only") lines.push("AI copy suggestions were unavailable, so proposed text is listed for review without changes.");
  if (input.plannerMode === "token_cap") lines.push("The AI planning budget was reached, so no new copy suggestions were generated.");
  lines.push(...input.act.limitMessages);
  if (input.verify.verdicts.length) {
    lines.push(`Movement (not causation): ${input.verify.verdicts.join("; ")}`);
  } else {
    lines.push("No matured measurements this cycle.");
  }
  return lines.join("\n");
}
