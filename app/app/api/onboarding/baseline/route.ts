import { NextResponse } from "next/server";
import { z } from "zod";
import { requireOnboardingOrg } from "@/lib/onboarding/auth";
import { createServiceClient } from "@/lib/db/client";
import { auditPage, auditContextFromHtml } from "@/lib/core/rubric";
import { normalizeSiteUrl } from "@/lib/onboarding/pairing";
import { safeFetch } from "@/lib/tools/fetch";

const Body = z.object({ siteId: z.string().uuid() });
function publicHost(host: string) {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || h === "::1") return false;
  if (/^(10\.|127\.|169\.254\.|192\.168\.|0\.)/.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h)) return false;
  return true;
}
export async function GET(req: Request) {
  const owner = await requireOnboardingOrg();
  if ("error" in owner) return NextResponse.json({ error: owner.error }, { status: owner.status });
  const { orgId } = owner;
  const siteId = new URL(req.url).searchParams.get("siteId");
  if (!siteId || !/^[0-9a-f-]{36}$/i.test(siteId)) return NextResponse.json({ error: "A saved site is required" }, { status: 400 });
  const db = createServiceClient();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  const { data } = await db.from("reports").select("payload").eq("org_id", orgId).eq("site_id", siteId).eq("kind", "onboarding_baseline").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!data) return NextResponse.json({ error: "Baseline report not found" }, { status: 404 });
  return NextResponse.json(data.payload);
}

export async function POST(req: Request) {
  const owner = await requireOnboardingOrg(); if ("error" in owner) return NextResponse.json({ error: owner.error }, { status: owner.status }); const { orgId } = owner;
  if (!orgId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "A saved site is required" }, { status: 400 });
  const db = createServiceClient();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  const { data: site } = await db.from("sites").select("id,url,platform,settings").eq("id", parsed.data.siteId).eq("org_id", orgId).maybeSingle();
  if (!site) return NextResponse.json({ error: "Site not found" }, { status: 404 });
  let url: string;
  try { url = normalizeSiteUrl(site.url); } catch { return NextResponse.json({ error: "Invalid site URL" }, { status: 400 }); }
  const settings = site.settings && typeof site.settings === "object" ? site.settings as Record<string, unknown> : {};
  const onboarding = settings.onboarding && typeof settings.onboarding === "object" ? settings.onboarding as Record<string, unknown> : {};
  const auditUrl = typeof onboarding.auditUrl === "string" ? onboarding.auditUrl : url;
  if (new URL(auditUrl).host.toLowerCase() !== new URL(url).host.toLowerCase()) return NextResponse.json({ error: "Audit URL must belong to the saved site" }, { status: 400 });

  const auditParsedUrl = new URL(auditUrl);
  if (auditParsedUrl.protocol !== "https:" || !publicHost(auditParsedUrl.hostname)) return NextResponse.json({ error: "Baseline requires a public HTTPS site" }, { status: 400 });
  let fetched: Awaited<ReturnType<typeof safeFetch>>;
  try { fetched = await safeFetch(auditUrl, { timeoutMs: 12_000, maxBytes: 2_000_000, maxRedirects: 3, accept: ["text/html", "application/xhtml+xml"] }); }
  catch { return NextResponse.json({ error: "Could not safely fetch the audited HTML page" }, { status: 502 }); }
  if (new URL(fetched.url).host.toLowerCase() !== new URL(url).host.toLowerCase()) return NextResponse.json({ error: "The audited page redirected to a different site" }, { status: 502 });
  if (fetched.status < 200 || fetched.status >= 300) return NextResponse.json({ error: `Site returned HTTP ${fetched.status}` }, { status: 502 });
  const report = auditPage(auditContextFromHtml(fetched.text, { url: fetched.url, status_code: fetched.status }));
  const fixes = report.signals.filter((signal) => signal.status === "warn" || signal.status === "fail").map((signal) => ({
    key: signal.key, label: signal.label, status: signal.status, evidence: signal.evidence,
    recommendation: `Review ${signal.label.toLowerCase()} and make the change in ${site.platform === "wordpress" ? "WordPress" : "your platform"}.`,
  }));
  const summary = `Baseline audit for ${fetched.url}\nRubric total: ${report.score.total_score == null ? "n/a" : `${(report.score.total_score * 100).toFixed(1)}%`}\nSignals evaluated: ${report.signals.length}\nPotential fixes: ${fixes.length}`;
  const payload = { summary, score: report.score.total_score, report, fixes, mode: site.platform === "wordpress" ? "dry_run" : "report_mode" };
  const { error: saveError } = await db.from("reports").insert({ org_id: orgId, site_id: site.id, kind: "onboarding_baseline", payload });
  if (saveError) return NextResponse.json({ error: "Could not save baseline report" }, { status: 500 });
  await db.from("sites").update({ settings: { ...settings, onboarding: { ...onboarding, step: "complete", baselineReport: true, dryRun: true } } }).eq("id", site.id).eq("org_id", orgId);
  return NextResponse.json(payload);
}
