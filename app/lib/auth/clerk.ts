/**
 * Clerk Organizations → Supabase JWT (third-party auth).
 * Configure Clerk session token claims: org_id, org_role.
 */
export type ClerkOrgClaims = {
  orgId: string | null;
  orgRole: string | null;
  userId: string | null;
};

export function claimsFromJwt(payload: Record<string, unknown> | null | undefined): ClerkOrgClaims {
  if (!payload) return { orgId: null, orgRole: null, userId: null };
  const orgId = (payload.org_id ?? payload.orgId) as string | undefined;
  const orgRole = (payload.org_role ?? payload.orgRole) as string | undefined;
  const sub = payload.sub as string | undefined;
  return { orgId: orgId ?? null, orgRole: orgRole ?? null, userId: sub ?? null };
}

export function tenantScopeFromClaims(claims: ClerkOrgClaims) {
  const orgId = claims.orgId?.trim();
  if (!orgId) throw new Error("Active Clerk organization required");
  return { orgId, orgRole: claims.orgRole ?? "org:member" };
}
