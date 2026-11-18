import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createChangeLog } from "../app/lib/db/repos/changes";
import { createSupabaseAgentRunStore } from "../app/lib/agent/store";
import { runWeeklyCycle } from "../app/lib/agent/cycle";
import { createWordPressConnector } from "../app/lib/tools/site/wordpress";
import { createFakeGsc } from "../app/lib/tools/google/fake";
import { createFakeDataProvider } from "../app/lib/tools/data/fake";
import type { SiteContext } from "../app/lib/agent/context";
import type { SafeFetcher } from "../app/lib/agent/observe";
import type { Planner } from "../app/lib/agent/llm";

const root = fileURLToPath(new URL("..", import.meta.url));
const localSecret = "rankra-local-e2e-secret-only-not-production";
const localWpUrl = "http://localhost:8888";
const createClient: (url: string, key: string, options: Record<string, unknown>) => any = createRequire(new URL("../app/package.json", import.meta.url))("@supabase/supabase-js").createClient;

function run(command: string, args: string[], timeout = 180_000): string {
  const isWindows = process.platform === "win32";
  const executable = isWindows ? (process.env.ComSpec ?? "cmd.exe") : command;
  const commandArgs = isWindows
    ? ["/d", "/s", "/c", `${command} ${args.join(" ")}`]
    : args;
  const env = { ...process.env };
  if (command === "npx" && args[0] === "@wordpress/env") {
    const preload = path.resolve(root, "scripts/wp-env-host-user.cjs").replaceAll("\\", "/");
    env.NODE_OPTIONS = [env.NODE_OPTIONS, `--require=\"${preload}\"`].filter(Boolean).join(" ");
  }
  const result = spawnSync(executable, commandArgs, { cwd: root, env, encoding: "utf8", timeout, windowsHide: true });
  if (result.error || result.status !== 0) {
    const diagnostic = [result.error?.message, result.stderr?.trim(), result.stdout?.trim()].filter(Boolean).join("\n");
    throw new Error(`${command} ${args.join(" ")} failed (${result.status ?? "no exit code"}). ${diagnostic}`);
  }
  return result.stdout;
}

function envFromSupabaseStatus(): Record<string, string> {
  const output = run("npx", ["supabase", "status", "-o", "env"], 60_000);
  const values: Record<string, string> = {};
  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^(API_URL|SERVICE_ROLE_KEY)=(.*)$/);
    if (match) values[match[1]!] = match[2]!.replace(/^['"]|['"]$/g, "");
  }
  if (!values.API_URL || !values.SERVICE_ROLE_KEY) throw new Error("Local Supabase is not running. Start it with `npx supabase start`.");
  return values;
}

function ensureWordPress(): void {
  try {
    const status = JSON.parse(run("npx", ["@wordpress/env", "status", "--json"], 60_000)) as { status?: string };
    if (status.status === "running") return;
  } catch {
    // A new wp-env project has no status until it has started once.
  }
  console.log("[e2e] Starting isolated WordPress and Yoast environment");
  run("npx", ["@wordpress/env", "start"], 600_000);
}

function parseSeed(output: string): { pages: Array<{ id: number; url: string }>; attachmentId: number } {
  const line = output.split(/\r?\n/).findLast((value) => value.trim().startsWith("{"));
  if (!line) throw new Error("WordPress fixture seeding returned no JSON result.");
  const parsed = JSON.parse(line) as { pages: Array<{ id: number; url: string }>; attachmentId: number };
  assert.equal(parsed.pages.length, 6, "expected six seeded WordPress pages");
  return parsed;
}

function readAttachmentAlt(attachmentId: number): string {
  const output = run("npx", ["@wordpress/env", "run", "cli", "wp", "post", "meta", "list", String(attachmentId), "--keys=_wp_attachment_image_alt", "--format=json"]);
  const line = output.split(/\r?\n/).findLast((value) => value.trim().startsWith("["));
  const rows = line ? JSON.parse(line) as Array<{ meta_key: string; meta_value: string }> : [];
  return rows.find((row) => row.meta_key === "_wp_attachment_image_alt")?.meta_value ?? "";
}

const fetcher: SafeFetcher = async (url, options) => {
  const response = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(Math.max(options?.timeoutMs ?? 10_000, 60_000)),
  });
  const text = await response.text();
  return {
    url: response.url || url,
    status: response.status,
    text,
    bodyBytes: Buffer.byteLength(text),
    headers: Object.fromEntries(response.headers.entries()),
  };
};

async function main() {
  process.chdir(root);
  console.log("[e2e] Checking local WordPress environment");
  ensureWordPress();
  const supabaseEnv = envFromSupabaseStatus();
  const db = createClient(supabaseEnv.API_URL, supabaseEnv.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const seed = parseSeed(run("npx", ["@wordpress/env", "run", "cli", "wp", "eval-file", "/var/www/html/wp-content/rankra-e2e/e2e-wordpress-seed.php"], 120_000));
  const orgId = `local-wp-e2e-${Date.now()}`;
  const { error: orgError } = await db.from("orgs").insert({ id: orgId, name: "Local WordPress E2E", type: "customer" });
  if (orgError) throw new Error(`Could not create local test organization: ${orgError.message}`);
  const { data: site, error: siteError } = await db.from("sites").insert({
    org_id: orgId, url: localWpUrl, platform: "wordpress", status: "active",
    settings: { autonomy: "auto_all_auto", dry_run: false, weekly_change_cap: 10, protected_paths: [] },
  }).select("id,org_id,url,platform,status,settings,created_at").single();
  if (siteError || !site) throw new Error(`Could not create local test site: ${siteError?.message ?? "no row returned"}`);
  const { error: connectionError } = await db.from("site_connections").insert({ org_id: orgId, site_id: site.id, connector_type: "wordpress", status: "active" });
  if (connectionError) throw new Error(`Could not persist the paired WordPress connector: ${connectionError.message}`);

  const connector = createWordPressConnector({ siteUrl: localWpUrl, signingSecret: localSecret, requestTimeoutMs: 60_000 });
  assert.equal(await connector.detect(), "wordpress", "signed connector pairing should succeed");
  const robotsResponse = await fetch(`${localWpUrl}/robots.txt`);
  assert.match(await robotsResponse.text(), /User-agent:\s*GPTBot[\s\S]*Disallow:\s*\//i, "fixture should begin with GPTBot blocked");
  assert.equal(readAttachmentAlt(seed.attachmentId), "", "fixture image should begin without alt text");
  const initialPage = await fetch(seed.pages[0]!.url);
  assert.doesNotMatch(await initialPage.text(), /<script[^>]+application\/ld\+json/i, "fixture pages should start without JSON-LD");
  const context: SiteContext = {
    orgId, siteId: site.id, site: site as SiteContext["site"],
    settings: { autonomy: "auto_all_auto", protectedPaths: [], topicsToAvoid: [], brandVoiceNotes: "", weeklyChangeCap: 10, dryRun: false, killSwitch: false },
    plan: { id: "starter", limits: { pages_fetched: 6, changes_per_week: 10, llm_tokens: 0 } as SiteContext["plan"]["limits"] },
    connections: [], siteConnection: null, siteConnectionSecret: null, gscConnection: null,
  };
  const planner: Planner = {
    async plan(observation) {
      const page = observation.pages.find((item) => {
        const observedPath = new URL(item.url).pathname.replace(/\/+$/, "") || "/";
        const seededPath = new URL(seed.pages[0]!.url).pathname.replace(/\/+$/, "") || "/";
        return new URL(item.url).origin === new URL(seed.pages[0]!.url).origin && observedPath === seededPath;
      });
      if (!page) throw new Error("Seed page was not discovered from the WordPress sitemap.");
      return {
        mode: "fake", tokensUsed: 0,
        plan: { opportunities: [
          { id: "meta-description", title: "Improve the page description", reason: "The page is missing a useful search description.", tier: "AUTO", action: "set_seo", field: "metaDescription", target: { pageId: page.id, kind: "page", url: page.url, field: "metaDescription" }, currentValue: null, proposedValue: "Practical local SEO guidance for small businesses, with clear steps to improve search visibility." },
          { id: "schema", title: "Add organization structured data", reason: "The site has no structured data yet.", tier: "AUTO", action: "set_schema", field: "schema", target: { pageId: page.id, kind: "page", url: page.url, field: "schema" } },
          { id: "image-alt", title: "Describe the site image", reason: "The image has no alternative text.", tier: "AUTO", action: "set_alt", field: "altText", target: { pageId: String(seed.attachmentId), kind: "page", url: page.url, field: "altText" }, currentValue: "", proposedValue: "Small business owner reviewing local search results" },
          { id: "new-page", title: "Create a local SEO guide", reason: "A useful supporting topic is missing.", tier: "APPROVAL", action: "create_draft", field: "content", target: { pageId: page.id, kind: "page", url: page.url, field: "content" }, proposedValue: "<p>A draft guide to practical local search improvements.</p>" },
        ] },
      };
    },
  };
  const store = createSupabaseAgentRunStore(db);
  const changes = createChangeLog(db);
  const payload = { orgId, siteId: site.id, dryRun: false, killSwitch: false, idempotencyKey: `wordpress-e2e:${site.id}:week-1` };
  const deps = {
    store, planner, site: connector, siteContext: context, gsc: createFakeGsc(), data: createFakeDataProvider(), fetcher,
    maxFetches: 16, guardrails: { orgId, siteId: site.id, dryRun: false, killSwitch: false, protectedPaths: [], maxChangesPerRun: 10, autonomy: "auto_all_auto" as const },
    actDeps: { changeLog: changes, siteName: "Local E2E Business", fetcher },
  };
  console.log("[e2e] Running the weekly cycle with a fake planner and live local WordPress connector");
  const first = await runWeeklyCycle(payload, deps);
  assert.equal(first.aborted, undefined, first.report);
  const replay = await runWeeklyCycle(payload, deps);
  assert.equal(replay.runId, first.runId, "same idempotency key should return the completed run");
  const { data: logged, error: logError } = await db.from("site_changes").select("*").eq("org_id", orgId).eq("site_id", site.id);
  if (logError) throw new Error(`Could not read local change log: ${logError.message}`);
  const byField = new Map((logged ?? []).map((change) => [change.field, change]));
  const meta = byField.get("metaDescription");
  const schema = byField.get("schema");
  const alt = byField.get("altText");
  const draft = byField.get("content");
  assert.ok(meta && schema && alt && draft, "meta, schema, alt text, and draft changes must be logged");
  assert.equal(meta.status, "applied");
  assert.equal(schema.status, "applied");
  assert.equal(alt.status, "applied");
  assert.equal(draft.status, "draft", "new-page proposals must remain drafts");
  assert.equal(logged?.length, 4, "replaying the same run must not create duplicate change rows");
  const changedMeta = await connector.getSeoFields({ id: seed.pages[0]!.url, kind: "page", url: seed.pages[0]!.url });
  assert.match(changedMeta.metaDescription ?? "", /Practical local SEO guidance/);
  assert.equal(readAttachmentAlt(seed.attachmentId), "Small business owner reviewing local search results");
  const schemaOutput = run("npx", ["@wordpress/env", "run", "cli", "wp", "option", "get", "rankra_schema_jsonld"]);
  const schemaLine = schemaOutput.split(/\r?\n/).findLast((value) => value.trim().startsWith("{"));
  assert.ok(schemaLine && JSON.parse(schemaLine)["@context"], "generated JSON-LD should be stored on the local site");
  const draftOutput = run("npx", ["@wordpress/env", "run", "cli", "wp", "post", "list", "--post_type=page", "--post_status=draft", "--fields=ID,post_title,post_status", "--format=json"]);
  const draftLine = draftOutput.split(/\r?\n/).findLast((value) => value.trim().startsWith("["));
  const wordpressDrafts = draftLine ? JSON.parse(draftLine) as Array<{ post_title: string; post_status: string }> : [];
  assert.equal(wordpressDrafts.filter((row) => row.post_title === "Create a local SEO guide" && row.post_status === "draft").length, 1, "idempotent replay should leave exactly one unpublished proposal");
  const reverted = await import("../app/lib/agent/act").then(({ revertChange }) => revertChange(connector, changes, { record: async () => undefined }, meta.id, orgId));
  assert.equal(reverted.reverted, true, "the logged meta change should undo cleanly");
  const restoredMeta = await connector.getSeoFields({ id: seed.pages[0]!.url, kind: "page", url: seed.pages[0]!.url });
  assert.equal(restoredMeta.metaDescription, "Existing description to restore after undo.");
  console.log(`[e2e] PASS: ${first.runId}; ${logged?.length ?? 0} unique logged changes; draft stayed unpublished; undo restored the prior description`);
  console.log(`[e2e] Fixture pages: ${seed.pages.length}; attachment: ${seed.attachmentId}; WordPress: ${localWpUrl}`);
}

main().catch((error: unknown) => {
  console.error(`[e2e] FAILED: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
