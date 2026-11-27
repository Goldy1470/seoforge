export function canViewPilotAdmin(userId: string | null | undefined, allowedUserIds: string | undefined): boolean {
  if (!userId) return false;
  return (allowedUserIds ?? "").split(",").map((id) => id.trim()).filter(Boolean).includes(userId);
}
