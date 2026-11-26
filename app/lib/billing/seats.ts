import { clerkClient } from "@clerk/nextjs/server";

export type OrganizationMembershipReader = {
  organizations: {
    getOrganizationMembershipList(input: { organizationId: string; limit: number }): Promise<{ totalCount: number }>;
    getOrganizationInvitationList(input: { organizationId: string; status: Array<"pending">; limit: number }): Promise<{ totalCount: number }>;
  };
};

export async function organizationSeatCount(orgId: string, reader?: OrganizationMembershipReader): Promise<number> {
  const client = reader ?? await clerkClient();
  const result = await client.organizations.getOrganizationMembershipList({ organizationId: orgId, limit: 1 });
  return result.totalCount;
}

export function canInviteWithinSeatLimit(members: number, pendingInvitations: number, limit: number): boolean {
  return members + pendingInvitations < limit;
}

export async function organizationSeatUsage(orgId: string, reader?: OrganizationMembershipReader) {
  const client = reader ?? await clerkClient();
  const [members, invitations] = await Promise.all([
    client.organizations.getOrganizationMembershipList({ organizationId: orgId, limit: 1 }),
    client.organizations.getOrganizationInvitationList({ organizationId: orgId, status: ["pending"], limit: 1 }),
  ]);
  return { members: members.totalCount, pendingInvitations: invitations.totalCount };
}
