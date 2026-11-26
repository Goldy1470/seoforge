import * as cheerio from "cheerio";
import { organizationJsonLd } from "../core/schema/json-ld";
import { isProtectedPath, resolveTier } from "../tools/site/guardrails";
import type { ContentRef, GuardrailContext, RiskTier, SeoFields, SiteConnector, WriteResult } from "../tools/site/types";
import { safeFetch, type SafeFetchOptions, type SafeFetchResult } from "../tools/fetch/safe-fetch";
import type { ChangeInput } from "../db/repos/changes";
import type { Json, SiteChangeRow } from "../db/types";
import type { PlanOpportunity } from "./plan-schema";
import type { RunUsage } from "./types";

export type ActResult = {
  applied: number;
  drafts: number;
  previews: number;
  skipped: number;
  reverted: number;
  changeIds: string[];
  limitMessages: string[];
};

export type ChangeLogPort = {
  record(input: ChangeInput): Promise<SiteChangeRow>;
  markApplied(orgId: string, changeId: string, platformChangeId?: string): Promise<SiteChangeRow>;
  markDraft(orgId: string, changeId: string, platformChangeId?: string): Promise<SiteChangeRow>;
  markPreview(orgId: string, changeId: string): Promise<SiteChangeRow>;
  markFailed(orgId: string, changeId: string): Promise<SiteChangeRow>;
  markReverted(orgId: string, changeId: string): Promise<SiteChangeRow>;
  get(orgId: string, changeId: string): Promise<SiteChangeRow | null>;
};

export type ApprovalWriter = { insert(orgId: string, row: { site_id: string; change_id: string; status: "pending"; requested_by: string | null; decided_by: null; decided_at: null }): Promise<unknown> };
export type AlertWriter = { insert(orgId: string, row: { site_id: string | null; severity: string; message: string; payload: Record<string, unknown> }): Promise<unknown> };
export type AuditWriter = { record(orgId: string, input: { actorId?: string | null; action: string; targetType?: string | null; targetId?: string | null; payload?: Record<string, unknown> }): Promise<unknown> };

export type ActDeps = {
  runId: string;
  changeLog?: ChangeLogPort;
  approvals?: ApprovalWriter;
  alerts?: AlertWriter;
  auditLog?: AuditWriter;
  fetcher?: (url: string, options?: SafeFetchOptions) => Promise<SafeFetchResult>;
  siteName?: string;
  isKillSwitchActive?: () => boolean | Promise<boolean>;
};

function currentValue(fields: SeoFields, field: string): string | null {
  const value = field === "metaDescription" ? fields.metaDescription
    : field === "canonical" ? fields.canonical
      : field === "robots" ? fields.robots
        : field === "schema" ? fields.schemaJsonLd
          : field === "llmsTxt" ? fields.llmsTxt
            : field === "title" ? fields.title : undefined;
  return typeof value === "string" ? value : null;
}

function isNoindex(html: string): boolean {
  const $ = cheerio.load(html);
  const robots = $("meta[name='robots'],meta[name='googlebot'],meta[name='bingbot']").map((_, node) => $(node).attr("content") ?? "").get().join(",").toLowerCase();
  return /(?:^|[,\s])noindex(?:$|[,\s])/.test(robots);
}

function hasValidSchema(html: string): boolean {
  const $ = cheerio.load(html);
  let count = 0;
  let invalid = false;
  $("script[type='application/ld+json']").each((_, node) => {
    count += 1;
    try { JSON.parse($(node).html() ?? ""); } catch { invalid = true; }
  });
  return count > 0 && !invalid;
}

function refFor(opportunity: PlanOpportunity): ContentRef | null {
  if (!opportunity.target) return null;
  return { id: opportunity.target.pageId, kind: opportunity.target.kind, url: opportunity.target.url };
}

function proposedFields(opportunity: PlanOpportunity): SeoFields | null {
  if (!opportunity.field || opportunity.proposedValue === undefined) return null;
  if (opportunity.field === "title") return { title: opportunity.proposedValue };
  if (opportunity.field === "metaDescription") return { metaDescription: opportunity.proposedValue };
  if (opportunity.field === "canonical") return { canonical: opportunity.proposedValue };
  if (opportunity.field === "robots") return { robots: opportunity.proposedValue };
  if (opportunity.field === "llmsTxt") return { llmsTxt: opportunity.proposedValue };
  return null;
}

function resolvedBefore(fields: SeoFields, opportunity: PlanOpportunity): Json {
  if (opportunity.field === "schema") return fields.schemaJsonLd ?? null;
  if (opportunity.field === "altText") return opportunity.currentValue ?? null;
  return currentValue(fields, opportunity.field ?? "") ?? null;
}

function isRiskTier(value: RiskTier): value is "AUTO" | "APPROVAL" | "NEVER" { return value === "AUTO" || value === "APPROVAL" || value === "NEVER"; }

export async function actOnPlan(
  site: SiteConnector,
  guardrails: GuardrailContext,
  opportunities: PlanOpportunity[],
  usage: RunUsage,
  deps: ActDeps = { runId: "untracked" },
): Promise<ActResult> {
  const result: ActResult = { applied: 0, drafts: 0, previews: 0, skipped: 0, reverted: 0, changeIds: [], limitMessages: [] };
  const fetcher = deps.fetcher ?? safeFetch;

  for (const opportunity of opportunities) {
    if ((await deps.isKillSwitchActive?.()) ?? guardrails.killSwitch) { result.skipped += 1; break; }
    if (!isRiskTier(opportunity.tier)) { result.skipped += 1; continue; }
    const ref = refFor(opportunity);
    if (!ref || !ref.url || !opportunity.field) { result.skipped += 1; continue; }
    let targetPath = "/";
    try { targetPath = new URL(ref.url).pathname; } catch { result.skipped += 1; continue; }
    if (isProtectedPath(targetPath, guardrails.protectedPaths)) { result.skipped += 1; continue; }

    const decision = resolveTier(opportunity.tier, { ...guardrails, changesApplied: guardrails.changesApplied + usage.changes + result.applied + result.drafts + result.previews });
    if (!decision.allowed || guardrails.billingAllowsWrites === false) {
      result.skipped += 1;
      if (guardrails.billingAllowsWrites === false) {
        const message = guardrails.billingWritePauseReason ?? "Site writes are paused by the current billing status; the remaining recommendations are in this report.";
        if (!result.limitMessages.includes(message)) result.limitMessages.push(message);
      }
      continue;
    }
    if (usage.changes + result.applied + result.drafts + result.previews >= guardrails.maxChangesPerRun) break;
    if (opportunity.action === "create_draft" && !guardrails.dryRun && guardrails.maxDraftsPerMonth !== undefined
      && (guardrails.draftsThisMonth ?? 0) + result.drafts >= guardrails.maxDraftsPerMonth) {
      result.skipped += 1;
      result.limitMessages.push("The monthly page-draft limit has been reached; the remaining page proposal was left for a later month.");
      break;
    }

    const fields = await site.getSeoFields(ref);
    let after: Json;
    let editFields: SeoFields | null = null;
    if (opportunity.action === "set_schema") {
      after = organizationJsonLd(deps.siteName ?? new URL(ref.url).hostname, ref.url);
    } else if (opportunity.action === "set_alt" && typeof opportunity.proposedValue === "string") {
      after = opportunity.proposedValue;
    } else if (opportunity.action === "create_draft" && typeof opportunity.proposedValue === "string") {
      after = opportunity.proposedValue;
    } else {
      editFields = proposedFields(opportunity);
      if (!editFields) { result.skipped += 1; continue; }
      after = Object.values(editFields)[0] ?? null;
    }
    const before = resolvedBefore(fields, opportunity);
    const changeInput: ChangeInput = {
      orgId: guardrails.orgId,
      siteId: guardrails.siteId,
      runId: deps.runId,
      opportunityId: opportunity.id,
      riskTier: decision.effectiveTier,
      target: { platform: await site.detect(), kind: ref.kind, id: ref.id, url: ref.url },
      field: opportunity.field,
      before,
      after,
      reason: opportunity.reason,
    };
    if (!deps.changeLog) { result.skipped += 1; continue; }
    const logged = await deps.changeLog.record(changeInput);

    if (logged.status === "applied") { result.changeIds.push(logged.id); result.applied += 1; continue; }
    if (logged.status === "draft") {
      if (decision.effectiveTier === "APPROVAL" && deps.approvals) await deps.approvals.insert(guardrails.orgId, {
        site_id: guardrails.siteId, change_id: logged.id, status: "pending", requested_by: null, decided_by: null, decided_at: null,
      });
      result.changeIds.push(logged.id); result.drafts += 1; continue;
    }
    if (logged.status === "preview") { result.changeIds.push(logged.id); result.previews += 1; continue; }
    if (logged.status === "failed" || logged.status === "reverted") { result.skipped += 1; continue; }

    if (opportunity.action === "create_draft") {
      if (guardrails.dryRun) {
        await deps.changeLog.markPreview(guardrails.orgId, logged.id);
        result.changeIds.push(logged.id);
        result.previews += 1;
        continue;
      }
      try {
        const draft = await site.createDraft({ ...ref, title: opportunity.title }, String(after));
        await deps.changeLog.markDraft(guardrails.orgId, logged.id, draft.changeId);
        if (deps.approvals) await deps.approvals.insert(guardrails.orgId, {
          site_id: guardrails.siteId, change_id: logged.id, status: "pending", requested_by: null, decided_by: null, decided_at: null,
        });
        result.changeIds.push(logged.id);
        result.drafts += 1;
      } catch {
        await deps.changeLog.markFailed(guardrails.orgId, logged.id);
        result.skipped += 1;
      }
      continue;
    }

    if (guardrails.dryRun) {
      await deps.changeLog.markPreview(guardrails.orgId, logged.id);
      result.changeIds.push(logged.id);
      result.previews += 1;
      continue;
    }

    if (decision.effectiveTier === "APPROVAL") {
      let draft: WriteResult | null = null;
      try {
        if (deps.approvals && site.stageApproval) draft = await site.stageApproval(ref, opportunity.field, String(after ?? ""));
        if (draft?.status === "applied") await site.revert(draft.changeId);
        await deps.changeLog.markDraft(guardrails.orgId, logged.id, draft?.status === "draft" ? draft.changeId : undefined);
        if (deps.approvals) await deps.approvals.insert(guardrails.orgId, {
          site_id: guardrails.siteId, change_id: logged.id, status: "pending", requested_by: null, decided_by: null, decided_at: null,
        });
        result.changeIds.push(logged.id);
        result.drafts += 1;
      } catch (error) {
        await deps.changeLog.markFailed(guardrails.orgId, logged.id);
        result.skipped += 1;
        void error;
      }
      continue;
    }

    let write: WriteResult | null = null;
    try {
      const beforePage = await fetcher(ref.url, { accept: ["text/html", "application/xhtml+xml"] });
      if (beforePage.status >= 400) {
        if (logged && deps.changeLog) await deps.changeLog.markFailed(guardrails.orgId, logged.id);
        result.skipped += 1;
        continue;
      }
      if (opportunity.action === "set_schema") write = await site.setSchema(ref, String(after));
      else if (opportunity.action === "set_alt") write = await site.setAltText(ref, ref.id, String(after));
      else write = await site.setSeoFields(ref, editFields!, decision.effectiveTier);
      if (write.status === "skipped") {
        await deps.changeLog.markFailed(guardrails.orgId, logged.id);
        result.skipped += 1;
        continue;
      }
      if (write.status === "draft") {
        await deps.changeLog.markDraft(guardrails.orgId, logged.id, write.changeId);
        if (deps.approvals) await deps.approvals.insert(guardrails.orgId, {
          site_id: guardrails.siteId, change_id: logged.id, status: "pending", requested_by: null, decided_by: null, decided_at: null,
        });
        result.changeIds.push(logged.id);
        result.drafts += 1;
        continue;
      }
      const afterPage = await fetcher(ref.url, { accept: ["text/html", "application/xhtml+xml"] });
      const regressed = afterPage.status >= 400
        || (!isNoindex(beforePage.text) && isNoindex(afterPage.text))
        || (hasValidSchema(beforePage.text) && !hasValidSchema(afterPage.text))
        || (opportunity.action === "set_schema" && !hasValidSchema(afterPage.text));
      if (regressed) {
        await site.revert(write.changeId);
        await deps.changeLog.markReverted(guardrails.orgId, logged.id);
        if (deps.alerts) await deps.alerts.insert(guardrails.orgId, {
          site_id: guardrails.siteId, severity: "high", message: "A site change failed its safety check and was automatically undone.",
          payload: { changeId: logged?.id ?? write.changeId, targetUrl: ref.url, reason: "post_write_check_failed" },
        });
        result.reverted += 1;
        result.changeIds.push(logged.id);
        continue;
      }
      await deps.changeLog.markApplied(guardrails.orgId, logged.id, write.changeId);
      result.changeIds.push(logged.id);
      result.applied += 1;
    } catch {
      if (write) {
        try { await site.revert(write.changeId); } catch { /* keep the original failure and alert */ }
      }
      await deps.changeLog.markFailed(guardrails.orgId, logged.id);
      if (write && deps.alerts) await deps.alerts.insert(guardrails.orgId, {
        site_id: guardrails.siteId, severity: "high", message: "Rankra could not verify a site change and attempted to undo it.",
        payload: { changeId: logged?.id ?? write.changeId, targetUrl: ref.url, reason: "post_write_check_exception" },
      });
      result.skipped += 1;
    }
  }

  return result;
}

export async function revertChange(
  site: SiteConnector,
  changes: ChangeLogPort,
  auditLog: AuditWriter,
  changeId: string,
  orgId: string,
): Promise<{ reverted: boolean; reason?: string }> {
  const change = await changes.get(orgId, changeId);
  if (!change) return { reverted: false, reason: "Change not found." };
  if (change.status === "reverted") return { reverted: false, reason: "Change was already reverted." };
  if (change.status !== "applied") return { reverted: false, reason: "Only applied changes can be undone." };
  const result = await site.revert(change.platform_change_id ?? change.id);
  if (result.status === "skipped") return { reverted: false, reason: "The platform could not undo this change." };
  await changes.markReverted(orgId, change.id);
  await auditLog.record(orgId, {
    action: "site_change.reverted", targetType: "site_change", targetId: change.id,
    payload: { field: change.field, targetUrl: change.target_url, before: change.before_value as Json },
  });
  return { reverted: true };
}
