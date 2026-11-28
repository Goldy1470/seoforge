# Staging setup and smoke test

This smoke exercises one isolated Rankra weekly run against test infrastructure. It can create a Clerk organization, write one AUTO SEO change to a throwaway WordPress site, send a test email, and incur up to $1 in model usage. Keep staging credentials in a staging-only secret store; do not put them in this repository.

## Isolated services

1. Create a separate Supabase project and apply every migration in `supabase/migrations`. Configure the `store_site_connection_secret`, `read_site_connection_secret`, and `delete_site_connection_secret` Vault RPCs used by the app.
2. Create a separate Trigger.dev project/environment linked to that Supabase project. Deploy the `rankra-weekly-site-run` task into the staging environment and set its staging-only Supabase, Anthropic, Resend, and app URL secrets. Set `STAGING_TRIGGER_ENV=staging` locally and use the matching project reference and secret key.
3. Deploy the app to a staging HTTPS URL. Configure its staging Supabase, Clerk development instance, Trigger.dev, Anthropic, Resend, and Dodo test-mode variables. Never copy Production values into staging.
4. Use a Resend-verified test sending domain and a dedicated inbox. The Clerk development admin user's primary email must exactly match `STAGING_TEST_INBOX`.
5. Create a throwaway public HTTPS WordPress installation, install and activate the Rankra plugin, and keep its URL in `STAGING_WORDPRESS_URL`. Seed one safe title or meta-description issue so the weekly run produces an AUTO change. Do not use customer content.
6. Ensure the staging WordPress site, app, Supabase, Trigger.dev environment, Clerk instance, and Resend account have no production data or credentials. Dodo must be in test mode.

## Configuration check

Set these variables from a staging-only secret source: `STAGING_APP_URL`, `STAGING_SUPABASE_URL`, `STAGING_SUPABASE_SERVICE_ROLE_KEY`, `STAGING_WORDPRESS_URL`, `STAGING_ANTHROPIC_API_KEY`, `STAGING_SPEND_CAP_USD` (maximum `$1.00`), `STAGING_TRIGGER_ENV=staging`, `STAGING_TRIGGER_SECRET_KEY`, `STAGING_TRIGGER_PROJECT_REF`, `STAGING_RESEND_API_KEY`, `STAGING_RESEND_FROM`, `STAGING_TEST_INBOX`, `STAGING_CLERK_SECRET_KEY`, `STAGING_CLERK_ADMIN_USER_ID`, and `STAGING_DODO_MODE=test`.

The live procedure requires both `STAGING_SMOKE_APPROVED=true` and the `--run-live` argument. The configuration-only check needs no approval flag and makes no external calls. To run it without loading any real credentials, set syntactically valid dummy values in the current PowerShell session:

```powershell
cd app
$env:STAGING_APP_URL = "https://rankra-preview.example.test"
$env:STAGING_SUPABASE_URL = "https://rankra-stage.supabase.co"
$env:STAGING_WORDPRESS_URL = "https://rankra-wp-stage.example.test"
$env:STAGING_ANTHROPIC_API_KEY = "sk-ant-stage-dummy"
$env:STAGING_SPEND_CAP_USD = "1"
$env:STAGING_TRIGGER_ENV = "staging"
$env:STAGING_SUPABASE_SERVICE_ROLE_KEY = "stage-dummy-role-key"
$env:STAGING_CLERK_SECRET_KEY = "sk_test_stage-dummy"
$env:STAGING_CLERK_ADMIN_USER_ID = "user_stage_dummy"
$env:STAGING_TRIGGER_SECRET_KEY = "tr_dev_stage-dummy"
$env:STAGING_TRIGGER_PROJECT_REF = "proj_stage_dummy"
$env:STAGING_RESEND_API_KEY = "re_stage-dummy"
$env:STAGING_RESEND_FROM = "Rankra Stage <smoke@stage-mail.example.test>"
$env:STAGING_TEST_INBOX = "qa@example.test"
$env:STAGING_DODO_MODE = "test"
npm run staging:smoke -- --check-only
```

Expected output: `Staging configuration is isolated. Maximum model spend: $1.00.` The configuration check validates only the supplied values; it does not call providers. Production-looking URLs/credentials, non-HTTPS targets, invalid inbox/sender values, and spend caps over `$1.00` are rejected.

## Live smoke (approval required)

Set `STAGING_SMOKE_APPROVED=true` only after the owner explicitly approves creating test resources, modifying the throwaway WordPress site, sending email to the test inbox, and up to `$1.00` in model usage. Do not run the following command before that approval. The script also invokes the deployed staging Trigger task and Resend receipt API. It does not make a citation web-search call for the smoke run.

```powershell
cd app
npm run staging:smoke -- --run-live
```

The script creates a temporary Clerk organization, inserts its staging test subscription/site, pairs WordPress through the staging app, triggers one weekly job with a conservative token ceiling, verifies that the resulting write is AUTO, checks the live title/meta description, and reverts the change. It then confirms the weekly report has a Resend receipt delivered to the Clerk test user's inbox and verifies recorded model usage is within the configured cap. A successful run prints JSON with the temporary resource ids, `reverted: true`, `emailDelivered: true`, and estimated model spend.

The script intentionally does not delete the temporary Clerk organization, database rows, task run, or email receipt; preserve the output ids for staging cleanup. The `$1.00` cap covers estimated model usage only. Resend, hosting, WordPress, and other provider charges may be separate.
