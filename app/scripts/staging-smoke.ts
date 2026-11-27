import { createHash, generateKeyPairSync, privateDecrypt, constants } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { clerkClient } from "@clerk/nextjs/server";
import { tasks, runs } from "@trigger.dev/sdk";
import * as cheerio from "cheerio";
import { parseStagingSmokeConfig, type StagingSmokeConfig } from "../lib/staging/safety";
import { newPairingCode, PAIRING_TTL_MS } from "../lib/onboarding/pairing";
import { DEFAULT_LIMITS } from "../lib/agent/limits";
import { estimateLlmCostMicro } from "../lib/tools/billing/llm-cost";

export function stagingSmokeConfig(env: NodeJS.ProcessEnv, requireApproval = true): StagingSmokeConfig {
  return parseStagingSmokeConfig(env, { requireApproval });
}

async function waitFor<T>(read: () => Promise<T | null>, label: string, timeoutMs = 10 * 60_000): Promise<T> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const value = await read();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  throw new Error(`Timed out waiting for ${label}.`);
}

async function main() {
  const checkOnly = process.argv.includes("--check-only");
  const runLive = process.argv.includes("--run-live");
  if (checkOnly && runLive) throw new Error("Choose either --check-only or --run-live, not both.");
  const config = stagingSmokeConfig(process.env, runLive);
  if (checkOnly) {
    console.log(`Staging configuration is isolated. Maximum model spend: $${(config.spendCapMicro / 1_000_000).toFixed(2)}.`);
    return;
  }
  if (!runLive) throw new Error("No external calls made. After owner approval, add --run-live to execute the staging-only smoke.");

  process.env.NEXT_PUBLIC_SUPABASE_URL = config.supabaseUrl;
  process.env.SUPABASE_SERVICE_ROLE_KEY = config.supabaseServiceKey;
  process.env.CLERK_SECRET_KEY = process.env.STAGING_CLERK_SECRET_KEY;
  process.env.TRIGGER_SECRET_KEY = config.triggerSecret;
  process.env.TRIGGER_PROJECT_REF = config.triggerProjectRef;
  process.env.ANTHROPIC_API_KEY = config.anthropicKey;
  process.env.RESEND_API_KEY = config.resendKey;
  process.env.EMAIL_FROM = config.resendFrom;
  process.env.NEXT_PUBLIC_SITE_URL = config.appUrl;

  const clerk = await clerkClient();
  const admin = await clerk.users.getUser(config.clerkUserId);
  const primaryEmail = admin.primaryEmailAddress?.emailAddress?.toLowerCase();
  if (!primaryEmail || primaryEmail !== config.testInbox.toLowerCase()) throw new Error("The Clerk development admin email must match STAGING_TEST_INBOX.");
  const stamp = new Date().toISOString().replace(/[^0-9]/g, "").slice(0, 14);
  const organization = await clerk.organizations.createOrganization({ name: `Rankra smoke ${stamp}`, createdBy: config.clerkUserId });
  const db = createClient(config.supabaseUrl, config.supabaseServiceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: orgError } = await db.from("orgs").upsert({ id: organization.id, name: `Rankra smoke ${stamp}` }, { onConflict: "id", ignoreDuplicates: true });
  if (orgError) throw new Error(`Staging org record failed: ${orgError.message}`);
  const { error: subError } = await db.from("subscriptions").upsert({ org_id: organization.id, plan_id: "starter", status: "active" }, { onConflict: "org_id" });
  if (subError) throw new Error(`Staging test plan setup failed: ${subError.message}`);
  const siteSettings = { site_name: `Rankra smoke ${stamp}`, dry_run: false, kill_switch: false, autonomy: "auto_all_auto", weekly_change_cap: 1 };
  const { data: site, error: siteError } = await db.rpc("create_org_site_with_limit", {
    p_org_id: organization.id, p_url: config.wordpressUrl, p_platform: "wordpress", p_settings: siteSettings,
  }).single();
  if (siteError || !site) throw new Error(`Staging WordPress site setup failed: ${siteError?.message ?? "site missing"}`);
  const siteId = (site as { id: string }).id;
  const publicPage = await fetch(config.wordpressUrl, { redirect: "manual", signal: AbortSignal.timeout(15_000) });
  if (!publicPage.ok) throw new Error(`Throwaway WordPress site returned HTTP ${publicPage.status}.`);

  const pairCode = newPairingCode();
  const pairExpires = new Date(Date.now() + PAIRING_TTL_MS).toISOString();
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  const { error: pairError } = await db.from("site_pairing_codes").insert({ org_id: organization.id, site_id: siteId,
    code_hash: createHash("sha256").update(pairCode).digest("hex"), expires_at: pairExpires });
  if (pairError) throw new Error(`Could not prepare the one-time WordPress pairing code: ${pairError.message}`);
  const pairingResponse = await fetch(new URL("/api/onboarding/pair", config.appUrl), { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: pairCode, site_url: config.wordpressUrl, public_key: publicKey }), signal: AbortSignal.timeout(30_000) });
  if (!pairingResponse.ok) throw new Error(`WordPress pairing failed (HTTP ${pairingResponse.status}).`);
  const paired = await pairingResponse.json() as { encrypted_secret?: string; site_id?: string };
  if (paired.site_id !== siteId || !paired.encrypted_secret) throw new Error("Pairing returned an unexpected site or missing encrypted secret.");
  const pairedSecret = privateDecrypt({ key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING }, Buffer.from(paired.encrypted_secret, "base64")).toString("utf8");

  const inputRate = Number(process.env.RANKRA_LLM_INPUT_USD_PER_MILLION ?? 8);
  const outputRate = Number(process.env.RANKRA_LLM_OUTPUT_USD_PER_MILLION ?? 40);
  if (![inputRate, outputRate].every((rate) => Number.isFinite(rate) && rate > 0)) throw new Error("Configured model token rates must be finite positive numbers for the spend cap.");
  const worstMicroPerToken = Math.max(inputRate, outputRate);
  const llmTokenCap = Math.min(DEFAULT_LIMITS.maxLlmTokens, Math.floor(config.spendCapMicro / worstMicroPerToken));
  if (llmTokenCap < 1) throw new Error("The configured spend cap is too small for one planner token.");
  const startedAt = new Date().toISOString();
  const idempotencyKey = `staging-smoke:${organization.id}`;
  const handle = await tasks.trigger("rankra-weekly-site-run", { orgId: organization.id, siteId, dryRun: false, killSwitch: false,
    llmTokenCap, skipCitationChecks: true, idempotencyKey } as never, { idempotencyKey });
  const run = await runs.poll(handle.id, { pollIntervalMs: 1_000 });
  if (!run.isSuccess) throw new Error(`Staging weekly task ended with status ${run.status}.`);

  const changes = await waitFor(async () => {
    const { data, error } = await db.from("site_changes").select("id,org_id,site_id,status,risk_tier,target_url,field,before_value,after_value,platform_change_id,created_at")
      .eq("org_id", organization.id).eq("site_id", siteId).gte("created_at", startedAt).order("created_at", { ascending: false });
    if (error) throw new Error(`Could not load staging changes: ${error.message}`);
    return data?.length ? data : null;
  }, "the saved staging change");
  if (changes.some((change: { risk_tier: string }) => change.risk_tier !== "AUTO")) throw new Error("Staging run created a non-AUTO write candidate; refusing to continue.");
  const appliedChanges = changes.filter((row: { status: string }) => row.status === "applied");
  if (appliedChanges.length !== 1) throw new Error(`Expected exactly one AUTO write, found ${appliedChanges.length}; refusing to continue.`);
  const change = appliedChanges[0];
  if (!change) throw new Error("Staging run did not apply an AUTO change. Seed the throwaway site with a safe title or meta description issue and retry.");
  const liveResponse = await fetch(change.target_url, { signal: AbortSignal.timeout(15_000) });
  if (!liveResponse.ok) throw new Error(`Changed page returned HTTP ${liveResponse.status}.`);
  const $ = cheerio.load(await liveResponse.text());
  const liveValue = change.field === "title" ? $("title").text().trim()
    : change.field === "metaDescription" ? $("meta[name='description']").attr("content")?.trim()
      : undefined;
  if (liveValue === undefined || liveValue !== String(change.after_value ?? "")) throw new Error(`Live page check failed for ${change.field}; the new value was not verified.`);

  const { data: connection, error: connectionError } = await db.from("site_connections").select("id,org_id,site_id,connector_type,vault_secret_id,status,created_at")
    .eq("org_id", organization.id).eq("site_id", siteId).eq("connector_type", "wordpress").maybeSingle();
  if (connectionError || !connection?.vault_secret_id) throw new Error("Could not load the staging WordPress connection for undo.");
  const secret = await db.rpc("read_site_connection_secret", { p_secret_id: connection.vault_secret_id });
  if (secret.error || typeof secret.data !== "string" || secret.data !== pairedSecret) throw new Error("The encrypted pairing secret does not match the stored staging connection.");
  const { loadSiteContext } = await import("../lib/agent/context");
  const { createSiteConnector } = await import("../lib/tools/site/factory");
  const { createRepositories } = await import("../lib/db/repos");
  const { createChangeLog } = await import("../lib/db/repos/changes");
  const { revertChange } = await import("../lib/agent/act");
  const context = await loadSiteContext(organization.id, siteId, { client: db });
  const repos = createRepositories(db);
  const reverted = await revertChange(createSiteConnector(context), createChangeLog(db), repos.auditLog, change.id, organization.id);
  if (!reverted.reverted) throw new Error(`Staging change undo failed: ${reverted.reason ?? "unknown reason"}`);

  const report = await waitFor(async () => {
    const { data, error } = await db.from("reports").select("id,payload").eq("org_id", organization.id).eq("site_id", siteId).eq("kind", "weekly")
      .gte("created_at", startedAt).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (error) throw new Error(`Could not load staging report: ${error.message}`);
    if (!data) return null;
    const payload = data.payload as Record<string, unknown> | undefined;
    return payload?.emailStatus === "sent" && Array.isArray(payload.emailIds) ? { id: data.id, emailIds: payload.emailIds as string[] } : null;
  }, "the weekly email delivery record");
  if (!report.emailIds.length) throw new Error("The weekly report did not save a Resend receipt id.");
  for (const emailId of report.emailIds) {
    const response = await fetch(`https://api.resend.com/emails/${encodeURIComponent(emailId)}`, { headers: { Authorization: `Bearer ${config.resendKey}` }, signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error(`Resend could not verify email ${emailId} (HTTP ${response.status}).`);
    const email = await response.json() as { to?: string[]; last_event?: string };
    if (!email.to?.some((address: string) => address.toLowerCase() === config.testInbox.toLowerCase()) || email.last_event !== "delivered") {
      throw new Error(`Weekly email ${emailId} is not confirmed delivered to the test inbox.`);
    }
  }
  const { data: usageRows } = await db.from("llm_usage").select("input_tokens,output_tokens").eq("org_id", organization.id).eq("site_id", siteId).gte("created_at", startedAt);
  const modelCostMicro = (usageRows ?? []).reduce((sum: number, row: { input_tokens: number; output_tokens: number }) =>
    sum + estimateLlmCostMicro(Number(row.input_tokens), Number(row.output_tokens)), 0);
  if (modelCostMicro > config.spendCapMicro) throw new Error(`Recorded model usage exceeded the configured $${(config.spendCapMicro / 1_000_000).toFixed(2)} cap.`);
  console.log(JSON.stringify({ status: "passed", orgId: organization.id, siteId, triggerRunId: handle.id, changeId: change.id,
    reverted: true, reportId: report.id, emailDelivered: true, estimatedModelCostUsd: (modelCostMicro / 1_000_000).toFixed(4),
    spendCapUsd: (config.spendCapMicro / 1_000_000).toFixed(2) }, null, 2));
}

if (process.argv[1]?.replaceAll("\\", "/").endsWith("/scripts/staging-smoke.ts")) {
  main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : "Staging smoke refused."); process.exitCode = 1; });
}
