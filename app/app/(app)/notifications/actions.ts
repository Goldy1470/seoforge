"use server";
import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/db/client";
import { saveNotificationPreference } from "@/lib/email/preferences";

export async function saveNotificationPreferences(formData: FormData) {
  const { orgId, userId } = await auth();
  if (!orgId || !userId) throw new Error("Sign in and choose an organization to update preferences.");
  const db = createServiceClient();
  if (!db) throw new Error("Notification settings are unavailable.");
  await saveNotificationPreference(db, orgId, userId, {
    weekly_report_enabled: formData.get("weeklyReport") === "on",
    approval_email_enabled: formData.get("approvalEmail") === "on",
  });
  revalidatePath("/notifications");
}
