import { agentPlanSchema, type AgentPlan, type PlanOpportunity } from "./plan-schema";
import type { Observation } from "./observe";
import type { OpportunityCandidate } from "./opportunities";

/** Product model id (Anthropic via Vercel AI SDK in production). */
export const RANKRA_MODEL_ID = "claude-opus-5-5";

export type Planner = {
  plan(observation: Observation, cap: number, candidates?: OpportunityCandidate[]): Promise<{ plan: AgentPlan; tokensUsed: number }>;
};

export function createFakePlanner(opportunities?: PlanOpportunity[]): Planner {
  return {
    async plan(observation, cap, candidates) {
      void observation;
      void candidates;
      const defaults: PlanOpportunity[] = [
        {
          id: "opp_title",
          title: "Improve title coverage",
          reason: "Title shares fewer than 60% of target query words.",
          tier: "AUTO",
          action: "set_seo",
        },
        {
          id: "opp_schema",
          title: "Add Organization schema",
          reason: "No JSON-LD blocks detected on the homepage.",
          tier: "AUTO",
          action: "set_schema",
        },
      ];
      const plan = agentPlanSchema.parse({ opportunities: (opportunities ?? defaults).slice(0, cap) });
      return { plan, tokensUsed: 1200 };
    },
  };
}

/** Live planner: only when ANTHROPIC_API_KEY is set (never in CI). */
export function createAnthropicPlanner(): Planner | null {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  return createFakePlanner(); // stub until Phase 6 wires generateObject
}
