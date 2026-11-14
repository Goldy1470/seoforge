export class MissingOrgError extends Error {
  constructor() {
    super("org_id is required for tenant data access");
    this.name = "MissingOrgError";
  }
}

export type TenantScope = {
  orgId: string;
  orgRole?: string;
};

export function requireOrgId(scope: Partial<TenantScope>): string {
  const orgId = scope.orgId?.trim();
  if (!orgId) throw new MissingOrgError();
  return orgId;
}

export function assertSiteInOrg(row: { org_id: string }, orgId: string) {
  if (row.org_id !== orgId) {
    throw new Error("site does not belong to org");
  }
}

/** Build Supabase filter fragment — always AND org_id for tenant tables. */
export function orgFilter(orgId: string) {
  return { org_id: requireOrgId({ orgId }) };
}
