# Production deploy checklist

Do not enable production schedules until the production Supabase migrations and all service secrets are present. The app startup hook fails in production if any required core variable is missing.

## Vercel production environment

Required core variables:

- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_APP_URL` (same canonical HTTPS app origin)
- `EMAIL_ACTION_TOKEN_SECRET` (random secret, at least 32 characters)
- `PUBLIC_RATE_LIMIT_SALT` (independent random secret, at least 32 characters)
- `TRIGGER_SECRET_KEY`, `TRIGGER_PROJECT_REF`

Set provider keys for the features being offered:

- Anthropic: `ANTHROPIC_API_KEY`
- treg.to: `TREG_TOKEN`
- Composio: `COMPOSIO_API_KEY`, plus `COMPOSIO_GSC_AUTH_CONFIG_ID` when enabling GSC OAuth
- Resend: `RESEND_API_KEY`, `EMAIL_FROM`
- Dodo: `DODO_PAYMENTS_API_KEY`, `DODO_PAYMENTS_WEBHOOK_KEY`, `DODO_PRODUCT_STARTER`, `DODO_PRODUCT_GROWTH`, `DODO_PRODUCT_PRO`, `DODO_PRODUCT_AGENCY`; set `DODO_API_BASE_URL` only when the account uses a non-default API host
- Internal cost view: `RANKRA_INTERNAL_ADMIN_USER_IDS` (comma-separated Clerk user IDs)

Keep `SUPABASE_SERVICE_ROLE_KEY`, `CLERK_SECRET_KEY`, `EMAIL_ACTION_TOKEN_SECRET`, `PUBLIC_RATE_LIMIT_SALT`, and provider keys server-only. Only variables prefixed `NEXT_PUBLIC_` belong in browser bundles.

## Trigger.dev production environment

Configure the production Trigger.dev environment with `TRIGGER_PROJECT_REF`, `TRIGGER_SECRET_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and the same provider keys needed by scheduled tasks (`ANTHROPIC_API_KEY`, `TREG_TOKEN`, `COMPOSIO_API_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, and Dodo keys when those jobs use them). Do not paste secrets into source control.

## Deployment commands

After setting the Vercel and Trigger.dev variables in their dashboards, run these commands from the repository root. Replace the placeholders with the production project references.

```powershell
npx supabase login
npx supabase link --project-ref <SUPABASE_PROJECT_REF>
npx supabase db push

Set-Location app
npx vercel login
npx vercel link
npx vercel deploy --prod

Set-Location ../jobs
npx trigger.dev@latest login
npm run deploy
```

The app deploys from `app/`; Trigger.dev deploys from `jobs/`. After deployment, verify the Dodo webhook URL (`https://<APP_DOMAIN>/api/webhooks/dodo`), run a report-mode audit, confirm the daily retention schedule, and confirm the weekly scheduler is enabled. This document does not deploy either service.
