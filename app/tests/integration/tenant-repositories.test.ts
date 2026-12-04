import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createRepositories } from "../../lib/db/repos";
import { createChangeLog } from "../../lib/db/repos/changes";

const url = process.env.SUPABASE_TEST_DB_URL;
const key = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
const enabled = Boolean(url && key);
const orgA = `repo_test_a_${crypto.randomUUID()}`;
const orgB = `repo_test_b_${crypto.randomUUID()}`;
let client: SupabaseClient;
let siteA = "";
let siteB = "";
let changeB = "";
let approvalB = "";

describe.skipIf(!enabled)("tenant repository integration (local Supabase)", () => {
  beforeAll(async () => {
    client = createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error: orgError } = await client.from("orgs").insert([
      { id: orgA, name: "repo test A" }, { id: orgB, name: "repo test B" },
    ]);
    if (orgError) throw new Error(orgError.message);
    const { data: sites, error: siteError } = await client.from("sites").insert([
      { org_id: orgA, url: `https://a-${crypto.randomUUID()}.example.test` },
      { org_id: orgB, url: `https://b-${crypto.randomUUID()}.example.test` },
    ]).select("id,org_id");
    if (siteError) throw new Error(siteError.message);
    siteA = sites?.find((site) => site.org_id === orgA)?.id ?? "";
    siteB = sites?.find((site) => site.org_id === orgB)?.id ?? "";
    const { data: run, error: runError } = await client.from("agent_runs").insert({ org_id: orgB, site_id: siteB, status: "running", step: "observe" }).select("id").single();
    if (runError) throw new Error(runError.message);
    const changeLog = createChangeLog(client);
    const change = await changeLog.record({
      orgId: orgB, siteId: siteB, runId: run.id, opportunityId: "opportunity_b", riskTier: "APPROVAL",
      target: { platform: "wordpress", kind: "page", id: "home", url: "https://example.test/" },
      field: "title", before: "Before", after: "After", reason: "Integration fixture",
    });
    changeB = change.id;
    const { data: approval, error: approvalError } = await client.from("approvals").insert({ org_id: orgB, site_id: siteB, change_id: changeB, status: "pending" }).select("id").single();
    if (approvalError) throw new Error(approvalError.message);
    approvalB = approval.id;
  });

  afterAll(async () => {
    if (!client) return;
    await client.from("orgs").delete().in("id", [orgA, orgB]);
  });

  it("prevents org A from reading or changing org B runs, changes, and approvals", async () => {
    const repos = createRepositories(client);
    expect(await repos.runs.list(orgA)).toEqual([]);
    expect(await repos.changes.list(orgA)).toEqual([]);
    expect(await repos.approvals.list(orgA)).toEqual([]);
    expect(await repos.runs.update(orgA, "missing", { step: "completed" })).toBeNull();
    expect(await repos.changes.update(orgA, changeB, { status: "reverted" })).toBeNull();
    expect(await repos.approvals.update(orgA, approvalB, { status: "approved" })).toBeNull();

    const inserted = await repos.approvals.insert(orgA, { site_id: siteA, change_id: null, status: "pending", requested_by: null, decided_by: null, decided_at: null });
    expect(inserted.org_id).toBe(orgA);
    expect(await repos.approvals.get(orgA, approvalB)).toBeNull();
  });
});
