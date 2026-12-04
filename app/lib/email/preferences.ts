import type { SupabaseClient } from "@supabase/supabase-js";
import { requireOrgId } from "@/lib/db/scope";

export type NotificationPreference = { weekly_report_enabled: boolean; approval_email_enabled: boolean };
const DEFAULT: NotificationPreference = { weekly_report_enabled: true, approval_email_enabled: true };

export async function getNotificationPreference(db: SupabaseClient, orgId: string, userId: string): Promise<NotificationPreference> {
  const org = requireOrgId({ orgId });
  const { data, error } = await db.from("notification_preferences").select("weekly_report_enabled,approval_email_enabled")
    .eq("org_id", org).eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Could not read notification preferences");
  return data ? { weekly_report_enabled: data.weekly_report_enabled, approval_email_enabled: data.approval_email_enabled } : DEFAULT;
}

export async function saveNotificationPreference(db: SupabaseClient, orgId: string, userId: string, input: NotificationPreference) {
  const org = requireOrgId({ orgId });
  const { error } = await db.from("notification_preferences").upsert({ org_id: org, user_id: userId,
    weekly_report_enabled: input.weekly_report_enabled, approval_email_enabled: input.approval_email_enabled, updated_at: new Date().toISOString() },
  { onConflict: "org_id,user_id" });
  if (error) throw new Error("Could not save notification preferences");
}
