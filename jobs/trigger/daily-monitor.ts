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
    const cutoff = Date.now() - 48 * 60 * 60 * 1000;
    const autoReverted: string[] = [];
    for (const finding of findings) {
      const alreadyAlerted = existingAlerts.some((alert) => alert.payload.code === finding.code && alert.payload.targetUrl === finding.targetUrl && alert.payload.day === today);
      if (!alreadyAlerted) await repositories.alerts.insert(orgId, {
        site_id: siteId, severity: finding.severity, message: finding.message,
        payload: { code: finding.code, day: today, ...(finding.targetUrl ? { targetUrl: finding.targetUrl } : {}) },
      });
      if (finding.severity !== "critical" || !finding.targetUrl) continue;
      const recent = changes.filter((row) => row.status === "applied" && row.target_url === finding.targetUrl && Date.parse(row.created_at) >= cutoff);
      for (const change of recent) {
        const result = await revertChange(createSiteConnector(context), changeLog, repositories.auditLog, change.id, orgId);
        if (result.reverted) autoReverted.push(change.id);
      }
    }
    return { findings, autoReverted, llmUsed: false };
  },
});
