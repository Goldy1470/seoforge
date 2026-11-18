import { auth } from "@clerk/nextjs/server";

export async function requireOnboardingOrg() {
  const session = await auth();
  if (!session.orgId || !session.userId) return { error: "Unauthorized", status: 401 as const };
  const role = session.orgRole ?? "";
  if (!(["org:admin", "org:owner", "admin", "owner"].includes(role))) {
    return { error: "Organization owner or admin role required", status: 403 as const };
  }
  return { orgId: session.orgId, userId: session.userId };
}