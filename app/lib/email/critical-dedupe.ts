export type RecentAlert = { created_at: string; payload: Record<string, unknown> };
export function alreadySentCriticalAlert(alerts: RecentAlert[], code: string, targetUrl: string | undefined, now = new Date()): boolean {
  const cutoff = now.getTime() - 24 * 60 * 60 * 1000;
  return alerts.some((alert) => alert.payload.code === code && alert.payload.targetUrl === targetUrl && Date.parse(alert.created_at) >= cutoff);
}
