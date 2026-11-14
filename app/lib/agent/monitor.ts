import type { SiteConnector } from "../tools/site/types";

export type MonitorFinding = { code: string; message: string; severity: "warn" | "critical" };

export async function runDailyMonitor(site: SiteConnector): Promise<MonitorFinding[]> {
  const findings: MonitorFinding[] = [];
  const health = await site.health();
  if (!health.ok) {
    findings.push({ code: "uptime", message: "Site health check failed", severity: "critical" });
  }
  return findings;
}
