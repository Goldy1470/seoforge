import type { ActResult } from "./act";
import type { AgentPlan } from "./plan-schema";
import type { Observation } from "./observe";
import type { VerifyResult } from "./verify";

export function buildWeeklyReport(input: {
  observation: Observation;
  plan: AgentPlan;
  act: ActResult;
  verify: VerifyResult;
}): string {
  const lines = [
    "Weekly Rankra report",
    `Rubric score snapshot: ${input.observation.rubricScore ?? "n/a"}`,
    `GSC query rows sampled: ${input.observation.gscRows}`,
    `Planned opportunities: ${input.plan.opportunities.length}`,
    `Applied: ${input.act.applied}, drafts: ${input.act.drafts}, skipped: ${input.act.skipped}`,
  ];
  if (input.verify.verdicts.length) {
    lines.push(`Movement (not causation): ${input.verify.verdicts.join("; ")}`);
  } else {
    lines.push("No matured measurements this cycle.");
  }
  return lines.join("\n");
}
