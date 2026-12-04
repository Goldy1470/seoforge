import { describe, expect, it } from "vitest";
import { approveOwnerChange, requireOwnerAdmin, saveOwnerSiteSettings, undoOwnerChange, type OwnerActionDeps, type OwnerSession } from "./owner-actions";
import type { ApprovalRow, SiteChangeRow } from "./db/types";
import { createFakeSiteConnector } from "./tools/site/fake";

const owner: OwnerSession = { userId: "user-a", orgId: "org-a", orgRole: "org:admin" };
function approval(status: ApprovalRow["status"] = "pending"): ApprovalRow {
  return { id: "approval-a", org_id: "org-a", site_id: "site-a", created_at: "2026-11-18T00:00:00Z", change_id: "change-a", status, requested_by: null, decided_by: null, decided_at: null };
}
function change(status: SiteChangeRow["status"] = "draft"): SiteChangeRow {
  return { id: "change-a", org_id: "org-a", site_id: "site-a", created_at: "2026-11-18T00:00:00Z", run_id: "run-a", risk_tier: "APPROVAL", status, target_platform: "wordpress", target_kind: "page", target_id: "page-a", target_url: "https://example.com/page", field: "title", before_value: "Old", after_value: "New", reason: "Improve title", idempotency_key: "key", before_snapshot: null, after_snapshot: null, platform_change_id: null };
}
function deps(overrides: Partial<OwnerActionDeps> = {}): OwnerActionDeps {
  const row = change("reverted");
  return {
    approvals: { async list() { return []; }, async get() { return null; }, async insert() { return approval(); }, async update() { return null; }, async remove() {} } as never,
    changes: { async list() { return []; }, async get() { return row; }, async insert() { return row; }, async update() { return row; }, async remove() {} } as never,
    sites: { async get() { return null; }, async updateSettings() { return null; } },
    async loadSite() { return { context: { settings: { protectedPaths: [] } } as never, connector: createFakeSiteConnector() }; },
    changeLog: { async get() { return row; }, async record() { return row; }, async markApplied() { return row; }, async markDraft() { return row; }, async markPreview() { return row; }, async markFailed() { return row; }, async markReverted() { return { ...row, status: "reverted" }; } },
    auditLog: { async record() {} },
    ...overrides,
  };
}

describe("owner actions authorization", () => {
  it("rejects non-owner roles before accessing data", async () => {
    const restricted: OwnerSession = { ...owner, orgRole: "org:member" };
    expect(() => requireOwnerAdmin(restricted)).toThrow("Only an organization owner or admin");
    await expect(approveOwnerChange(restricted, "approval-a", deps())).rejects.toThrow("Only an organization owner or admin");
  });

  it("cannot approve another organization’s approval id", async () => {
    let loaded = false;
    const scoped = deps({ approvals: { async get(orgId) { expect(orgId).toBe("org-a"); return null; } } as never, async loadSite() { loaded = true; throw new Error("must not load another org site"); } });
    const result = await approveOwnerChange(owner, "approval-owned-by-org-b", scoped);
    expect(result.handled).toBe(false);
    expect(loaded).toBe(false);
  });

  it("treats an already-handled approval as a no-op", async () => {
    let loaded = false;
    const handled = deps({ approvals: { async get() { return approval("approved"); } } as never, async loadSite() { loaded = true; throw new Error("already handled approvals cannot publish"); } });
    const result = await approveOwnerChange(owner, "approval-a", handled);
    expect(result.handled).toBe(false);
    expect(loaded).toBe(false);
  });

  it("validates and persists the business profile under snake_case site settings", async () => {
    let saved: Record<string, unknown> | undefined;
    const scoped = deps({
      async loadSite() {
        return {
          context: {
            site: { url: "https://example.com", settings: {} },
            settings: { weeklyChangeCap: 5 },
            plan: { limits: { changes_per_week: 10 } },
          } as never,
          connector: createFakeSiteConnector(),
        };
      },
      sites: {
        async get() { return null; },
        async updateSettings(orgId, siteId, settings) {
          expect(orgId).toBe("org-a");
          expect(siteId).toBe("site-a");
          saved = settings;
          return { id: siteId } as never;
        },
      },
    });
    await saveOwnerSiteSettings(owner, "site-a", {
      autonomy: "auto_low", protectedPaths: [], topicsToAvoid: [], brandVoiceNotes: "Plain",
      weeklyChangeCap: 5, dryRun: true, killSwitch: false,
      businessProfile: {
        business_description: "Local roofing company", services: ["Roof repair"], locations: ["Chennai"],
        important_pages: ["https://www.example.com/roofing/"], competitors: ["www.rival.test"],
        tracked_questions: ["Who repairs roofs?"],
      },
    }, scoped);
    expect(saved).toMatchObject({
      business_description: "Local roofing company",
      services: ["Roof repair"],
      locations: ["Chennai"],
      important_pages: ["https://www.example.com/roofing"],
      competitors: ["rival.test"],
      tracked_questions: ["Who repairs roofs?"],
    });
  });

  it("rejects foreign important-page URLs before updating site settings", async () => {
    let updated = false;
    const scoped = deps({
      async loadSite() {
        return {
          context: { site: { url: "https://example.com", settings: {} }, settings: { weeklyChangeCap: 5 }, plan: { limits: { changes_per_week: 10 } } } as never,
          connector: createFakeSiteConnector(),
        };
      },
      sites: { async get() { return null; }, async updateSettings() { updated = true; return null; } },
    });
    await expect(saveOwnerSiteSettings(owner, "site-a", {
      autonomy: "auto_low", protectedPaths: [], topicsToAvoid: [], brandVoiceNotes: "",
      weeklyChangeCap: 5, dryRun: true, killSwitch: false,
      businessProfile: { important_pages: ["https://foreign.test/path"] },
    }, scoped)).rejects.toThrow("Important page URLs must belong to this site");
    expect(updated).toBe(false);
  });
  it("treats undo of a reverted change as a no-op", async () => {
    const result = await undoOwnerChange(owner, "change-a", deps());
    expect(result.reverted).toBe(false);
    expect(result.reason).toContain("already reverted");
  });
});
