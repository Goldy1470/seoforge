import { z } from "zod";

export const planOpportunitySchema = z.object({
  id: z.string(),
  title: z.string(),
  reason: z.string().max(240),
  tier: z.enum(["AUTO", "APPROVAL"]),
  action: z.enum(["set_seo", "set_schema", "set_alt", "create_draft"]),
  field: z.string().optional(),
  target: z.object({ pageId: z.string(), kind: z.enum(["page", "post", "product", "collection"]), url: z.string(), field: z.string() }).optional(),
  currentValue: z.string().nullable().optional(),
  proposedValue: z.string().optional(),
});

export const agentPlanSchema = z.object({
  opportunities: z.array(planOpportunitySchema).max(10),
});

export type AgentPlan = z.infer<typeof agentPlanSchema>;
export type PlanOpportunity = z.infer<typeof planOpportunitySchema>;
