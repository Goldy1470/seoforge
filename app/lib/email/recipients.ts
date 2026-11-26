import { clerkClient } from "@clerk/nextjs/server";

/** The subset of Clerk's membership list the report needs. */
export type MembershipListReader = {
  organizations: {
    getOrganizationMembershipList(input: { organizationId: string; limit: number }): Promise<{
      data: { role: string; publicUserData?: { identifier?: string | null } | null }[];
    }>;
  };
};

/** Roles that receive the weekly report: the org owners/admins. */
const REPORT_ROLES = new Set(["org:admin", "admin"]);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Email addresses of the organisation's admins, deduplicated. Empty when none are found. */
export async function weeklyReportRecipients(orgId: string, reader?: MembershipListReader): Promise<string[]> {
  const client = reader ?? ((await clerkClient()) as unknown as MembershipListReader);
  const { data } = await client.organizations.getOrganizationMembershipList({ organizationId: orgId, limit: 100 });
  const emails = data
    .filter((m) => REPORT_ROLES.has(m.role))
    .map((m) => m.publicUserData?.identifier?.trim().toLowerCase() ?? "")
    .filter((e) => EMAIL.test(e));
  return [...new Set(emails)];
}
