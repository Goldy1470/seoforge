import { schemaTask } from "@trigger.dev/sdk";
import { z } from "zod";
import { createServiceClient } from "../../app/lib/db/client";
import { createRepositories } from "../../app/lib/db/repos";
import { createChangeLog } from "../../app/lib/db/repos/changes";
import { loadSiteContext } from "../../app/lib/agent/context";
import { runDailyMonitor } from "../../app/lib/agent/monitor";
import { createSiteConnector } from "../../app/lib/tools/site/factory";
import { createComposioGsc } from "../../app/lib/tools/google/composio";
import { revertChange } from "../../app/lib/agent/act";
import { deliverCriticalAlert } from "../../app/lib/email/deliver-critical-alert";
import { weeklyReportAdmins } from "../../app/lib/email/recipients";
import { createEnvMailer } from "../../app/lib/email/send";
import { recordProductEvent } from "../../app/lib/analytics/product-events";
import { alreadySentCriticalAlert } from "../../app/lib/email/critical-dedupe";

const ALERT_DEDUPE_MS = 24 * 60 * 60 * 1000;
const AUTO_REVERT_WINDOW_MS = 48 * 60 * 60 * 1000;

export const dailySiteMonitor = schemaTask({
  id: "rankra-daily-site-monitor",
  schema: z.object({ orgId: z.string(), siteId: z.string() }),
  concurrency: { perKey: 2 },
  run: async ({ orgId, siteId }) => {
    const db = createServiceClient();
    if (!db) return { findings: [], llmUsed: false, skipped: "database_unavailable" };
    const context = await loadSiteContext(orgId, siteId, { client: db });
    if (context.site.status !== "active" || context.settings.killSwitch) return { findings: [], llmUsed: false, skipped: "site_inactive_or_paused" };
    const repositories = createRepositories(db);
    const changes = await repositories.changes.list(orgId, { siteId, limit: 250 });
    const seenRobotsUrls = new Set<string>();
    const expectedNoindexUrls: string[] = [];
    for (const change of [...changes].filter((row) => row.field === "robots").sort((a, b) => b.created_at.localeCompare(a.created_at))) {
      if (seenRobotsUrls.has(change.target_url)) continue;
      seenRobotsUrls.add(change.target_url);
      if (change.status === "applied" && /noindex/i.test(String(change.after_value ?? ""))) expectedNoindexUrls.push(change.target_url);
    }
    const gsc = context.gscConnection && process.env.COMPOSIO_API_KEY ? createComposioGsc({ apiKey: process.env.COMPOSIO_API_KEY }) : undefined;
    const findings = await runDailyMonitor(createSiteConnector(context), {
      ...(gsc ? { gsc } : {}), orgId, siteUrl: context.site.url, expectedNoindexUrls,
    });
    const changeLog = createChangeLog(db);
    const existingAlerts = await repositories.alerts.list(orgId, { siteId, limit: 250 });
    const today = new Date().toISOString().slice(0, 10);
    // Alerts are emailed at most once per 24h per issue; changes stay eligible for automatic undo for 48h.
    const cutoff = Date.now() - ALERT_DEDUPE_MS;
    const revertCutoff = Date.now() - AUTO_REVERT_WINDOW_MS;
    const autoReverted: string[] = [];
    for (const finding of findings) {
      const previous = alreadySentCriticalAlert(existingAlerts, finding.code, finding.targetUrl, new Date())
        ? existingAlerts.find((alert) => alert.payload.code === finding.code && alert.payload.targetUrl === finding.targetUrl && Date.parse(alert.created_at) >= cutoff)
        : undefined;
      const alert = previous ?? await repositories.alerts.insert(orgId, {
        site_id: siteId, severity: finding.severity, message: finding.message,
        payload: { code: finding.code, day: today, ...(finding.targetUrl ? { targetUrl: finding.targetUrl } : {}) },
      });
      if (!previous && finding.severity === "critical") {
        await deliverCriticalAlert({ orgId, siteId, alertId: alert.id, siteName: String(context.site.settings.site_name ?? new URL(context.site.url).hostname), message: finding.message }, {
          db, mailer: createEnvMailer(), recipients: async (org) => (await weeklyReportAdmins(org)).map((member) => member.email),
          appUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "https://rankra.ai",
        });
      }
      if (finding.severity !== "critical" || !finding.targetUrl) continue;
      const recent = changes.filter((row) => row.status === "applied" && row.target_url === finding.targetUrl && Date.parse(row.created_at) >= revertCutoff);
      for (const change of recent) {
        const result = await revertChange(createSiteConnector(context), changeLog, repositories.auditLog, change.id, orgId);
        if (result.reverted) {
          autoReverted.push(change.id);
          try { await recordProductEvent(db, { orgId, siteId, event: "change_undone", idempotencyKey: `auto-revert:${change.id}`, properties: { automatic: true } }); } catch { /* telemetry is best effort */ }
        }
      }
    }
    for (const changeId of autoReverted) {
      const change = changes.find((row) => row.id === changeId);
      if (!change) continue;
      const alreadyAlerted = existingAlerts.some((row) => row.payload.code === "auto_reverted" && row.payload.changeId === changeId && Date.parse(row.created_at) >= cutoff);
      if (alreadyAlerted) continue;
      const alert = await repositories.alerts.insert(orgId, { site_id: siteId, severity: "critical",
        message: `Rankra restored the previous value on ${change.target_url} after a safety check detected a problem.`,
        payload: { code: "auto_reverted", changeId, targetUrl: change.target_url, day: today } });
      await deliverCriticalAlert({ orgId, siteId, alertId: alert.id, siteName: String(context.site.settings.site_name ?? new URL(context.site.url).hostname), message: alert.message }, {
        db, mailer: createEnvMailer(), recipients: async (org) => (await weeklyReportAdmins(org)).map((member) => member.email),
        appUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "https://rankra.ai",
      });
    }
    return { findings, autoReverted, llmUsed: false };
  },
});
