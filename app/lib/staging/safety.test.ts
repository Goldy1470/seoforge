import { describe, expect, it } from "vitest";
import { parseStagingSmokeConfig } from "./safety";
const valid = { STAGING_SMOKE_APPROVED: "true", STAGING_APP_URL: "https://preview-rankra.example", STAGING_SUPABASE_URL: "https://staging-db.example",
  STAGING_WORDPRESS_URL: "https://throwaway-wp.example", STAGING_ANTHROPIC_API_KEY: "sk-ant-staging-123", STAGING_SPEND_CAP_USD: "1.00",
  STAGING_TRIGGER_ENV: "staging", STAGING_SUPABASE_SERVICE_ROLE_KEY: "staging-service-key", STAGING_CLERK_SECRET_KEY: "sk_test_clerk", STAGING_CLERK_ADMIN_USER_ID: "user_staging",
  STAGING_TRIGGER_SECRET_KEY: "tr_dev_staging", STAGING_TRIGGER_PROJECT_REF: "proj-staging", STAGING_RESEND_API_KEY: "re_test_123", STAGING_RESEND_FROM: "Rankra <smoke@staging.example>",
  STAGING_TEST_INBOX: "owner@staging.example", STAGING_DODO_MODE: "test" };

describe("staging smoke safety", () => {
  it("requires explicit approval and limits the spend cap", () => {
    expect(() => parseStagingSmokeConfig({ ...valid, STAGING_SMOKE_APPROVED: "false" })).toThrow(/owner approval/);
    expect(() => parseStagingSmokeConfig({ ...valid, STAGING_SPEND_CAP_USD: "1.01" })).toThrow(/between/);
    expect(() => parseStagingSmokeConfig({ ...valid, STAGING_SPEND_CAP_USD: "0.001" })).toThrow(/between/);
    expect(parseStagingSmokeConfig(valid).spendCapMicro).toBe(1_000_000);
    const checkOnly = { ...valid, STAGING_SMOKE_APPROVED: undefined };
    expect(parseStagingSmokeConfig(checkOnly, { requireApproval: false }).spendCapMicro).toBe(1_000_000);
  });
  it("rejects production-looking targets and credentials", () => {
    expect(() => parseStagingSmokeConfig({ ...valid, STAGING_APP_URL: "https://rankra.ai" })).toThrow(/production/);
    expect(() => parseStagingSmokeConfig({ ...valid, STAGING_ANTHROPIC_API_KEY: "production-secret" })).toThrow(/production-looking/);
    expect(() => parseStagingSmokeConfig({ ...valid, STAGING_TRIGGER_ENV: "prod" })).toThrow(/non-production/);
  });
});
