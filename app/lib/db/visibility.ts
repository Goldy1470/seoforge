export type OrgRow = { id: string; parent_agency_org_id: string | null };

/** Mirrors SQL public.visible_org_ids() for unit tests and docs. */
export function visibleOrgIdsForCaller(callerOrgId: string, orgs: OrgRow[]): string[] {
  const ids = new Set<string>([callerOrgId]);
  for (const o of orgs) {
    if (o.parent_agency_org_id === callerOrgId) ids.add(o.id);
  }
  return [...ids];
}
