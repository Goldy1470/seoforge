import { describe, expect, it } from "vitest";
import { approveOwnerChange, requireOwnerAdmin, undoOwnerChange, type OwnerActionDeps, type OwnerSession } from "./owner-actions";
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

  it("treats undo of a reverted change as a no-op", async () => {
    const result = await undoOwnerChange(owner, "change-a", deps());
    expect(result.reverted).toBe(false);
    expect(result.reason).toContain("already reverted");
  });
});
