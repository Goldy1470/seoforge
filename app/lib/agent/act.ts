import { resolveTier } from "../tools/site/guardrails";
import type { GuardrailContext } from "../tools/site/types";
import type { SiteConnector } from "../tools/site/types";
import type { PlanOpportunity } from "./plan-schema";
import type { RunUsage } from "./types";

export type ActResult = {
  applied: number;
  drafts: number;
  skipped: number;
  changeIds: string[];
};

export async function actOnPlan(
  site: SiteConnector,
  guardrails: GuardrailContext,
  opportunities: PlanOpportunity[],
  usage: RunUsage,
): Promise<ActResult> {
  const changeIds: string[] = [];
  let applied = 0;
  let drafts = 0;
  let skipped = 0;

  for (const opp of opportunities) {
    const decision = resolveTier(opp.tier, guardrails);
    if (!decision.allowed) {
      skipped += 1;
      continue;
    }
    if (usage.changes >= guardrails.maxChangesPerRun) break;
    if (!guardrails.dryRun && guardrails.billingAllowsWrites === false) {
      skipped += 1;
      continue;
    }

    if (opp.action === "set_seo") {
      const res = await site.setSeoFields(
        { id: "home", kind: "page" },
        { title: "Rankra tuned title", metaDescription: "Clear meta for AI and search." },
        decision.effectiveTier,
      );
      changeIds.push(res.changeId);
      if (res.status === "draft") drafts += 1;
      else applied += 1;
      usage.changes += 1;
    } else if (opp.action === "set_schema") {
      const res = await site.setSchema(
        { id: "home", kind: "page" },
        '{"@context":"https://schema.org","@type":"Organization","name":"Example"}',
      );
      changeIds.push(res.changeId);
      applied += 1;
      usage.changes += 1;
    } else if (opp.action === "create_draft") {
      const res = await site.createDraft({ kind: "post", id: "new" }, "<p>Draft body</p>");
      changeIds.push(res.changeId);
      drafts += 1;
      usage.changes += 1;
    } else {
      skipped += 1;
    }
  }

  return { applied, drafts, skipped, changeIds };
}
