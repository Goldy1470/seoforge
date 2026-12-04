import { describe, it, expect } from "vitest";
import { visibleOrgIdsForCaller } from "./visibility";

const RUN = process.env.SUPABASE_TEST_DB_URL;

describe.skipIf(!RUN)("supabase RLS (live)", () => {
  it("placeholder — run supabase/tests/rls_sql.sh against local stack", () => {
    expect(RUN).toBeTruthy();
  });
});

describe("agency visibility model", () => {
  it("agency sees client org ids", () => {
    const rows = [
      { id: "org_agency", parent_agency_org_id: null },
      { id: "org_client", parent_agency_org_id: "org_agency" },
      { id: "org_other", parent_agency_org_id: null },
    ];
    expect(visibleOrgIdsForCaller("org_agency", rows)).toEqual(["org_agency", "org_client"]);
    expect(visibleOrgIdsForCaller("org_client", rows)).toEqual(["org_client"]);
    expect(visibleOrgIdsForCaller("org_other", rows)).toEqual(["org_other"]);
  });
});
