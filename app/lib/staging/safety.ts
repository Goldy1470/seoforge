export type StagingSmokeConfig = { appUrl: string; supabaseUrl: string; wordpressUrl: string; spendCapMicro: number; supabaseServiceKey: string;
  clerkUserId: string; triggerSecret: string; triggerProjectRef: string; anthropicKey: string; resendKey: string; resendFrom: string; testInbox: string };
const productionTerms = /(^|[./_-])(prod|production|rankra\.ai)([./:_-]|$)/i;

export function parseStagingSmokeConfig(env: NodeJS.ProcessEnv, options: { requireApproval?: boolean } = {}): StagingSmokeConfig {
  if (options.requireApproval !== false && env.STAGING_SMOKE_APPROVED !== "true") throw new Error("Refusing live staging smoke: set STAGING_SMOKE_APPROVED=true only after owner approval.");
  const appUrl = env.STAGING_APP_URL ?? "";
  const supabaseUrl = env.STAGING_SUPABASE_URL ?? "";
  const wordpressUrl = env.STAGING_WORDPRESS_URL ?? "";
  const apiKey = env.STAGING_ANTHROPIC_API_KEY ?? "";
  const spendCap = Number(env.STAGING_SPEND_CAP_USD ?? "1");
  for (const [name, value] of [["STAGING_APP_URL", appUrl], ["STAGING_SUPABASE_URL", supabaseUrl], ["STAGING_WORDPRESS_URL", wordpressUrl]] as const) {
    let parsed: URL;
    try { parsed = new URL(value); } catch { throw new Error(`${name} must be an absolute HTTPS URL.`); }
    if (parsed.protocol !== "https:") throw new Error(`${name} must use HTTPS.`);
    if (productionTerms.test(parsed.hostname) || productionTerms.test(parsed.pathname)) throw new Error(`${name} looks like production; staging smoke refused.`);
  }
  if (!apiKey || productionTerms.test(apiKey)) throw new Error("A staging-only Anthropic key is required; production-looking keys are refused.");
  if (!Number.isFinite(spendCap) || spendCap < 0.01 || spendCap > 1) throw new Error("STAGING_SPEND_CAP_USD must be between $0.01 and $1.00.");
  if (!env.STAGING_TRIGGER_ENV || /prod/i.test(env.STAGING_TRIGGER_ENV)) throw new Error("STAGING_TRIGGER_ENV must name a non-production Trigger.dev environment.");
  if (!env.STAGING_SUPABASE_SERVICE_ROLE_KEY || !env.STAGING_CLERK_SECRET_KEY || !env.STAGING_CLERK_ADMIN_USER_ID || !env.STAGING_TRIGGER_SECRET_KEY ||
    !env.STAGING_TRIGGER_PROJECT_REF || !env.STAGING_RESEND_API_KEY || !env.STAGING_RESEND_FROM || !env.STAGING_TEST_INBOX || !env.STAGING_DODO_MODE || !/test/i.test(env.STAGING_DODO_MODE)) {
    throw new Error("Staging Supabase, Clerk development, Trigger, Resend, test inbox, and Dodo test-mode settings are required.");
  }
  for (const key of ["STAGING_SUPABASE_SERVICE_ROLE_KEY", "STAGING_CLERK_SECRET_KEY", "STAGING_TRIGGER_SECRET_KEY", "STAGING_RESEND_API_KEY"]) {
    if (productionTerms.test(env[key] ?? "")) throw new Error(`${key} looks like a production credential; staging smoke refused.`);
  }
  const senderDomain = env.STAGING_RESEND_FROM.split("@").at(-1)?.replace(/[>\s]/g, "") ?? "";
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(senderDomain) || productionTerms.test(senderDomain)) throw new Error("STAGING_RESEND_FROM must use a verified non-production test sending domain.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.STAGING_TEST_INBOX)) throw new Error("STAGING_TEST_INBOX must be a valid test inbox address.");
  return { appUrl, supabaseUrl, wordpressUrl, spendCapMicro: Math.floor(spendCap * 1_000_000),
    supabaseServiceKey: env.STAGING_SUPABASE_SERVICE_ROLE_KEY, clerkUserId: env.STAGING_CLERK_ADMIN_USER_ID,
    triggerSecret: env.STAGING_TRIGGER_SECRET_KEY, triggerProjectRef: env.STAGING_TRIGGER_PROJECT_REF,
    anthropicKey: apiKey, resendKey: env.STAGING_RESEND_API_KEY, resendFrom: env.STAGING_RESEND_FROM, testInbox: env.STAGING_TEST_INBOX };
}
