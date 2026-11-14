# deploy.md — Phase 6+
## Trigger.dev (Phase 5)
Set `TRIGGER_PROJECT_REF` and `TRIGGER_SECRET_KEY` in Vercel; deploy tasks from `/jobs`.

## Email (Phase 6)
Configure transactional domain with SPF, DKIM, and DMARC before production sends.
Set EMAIL_FROM, EMAIL_API_KEY when wiring Resend/Postmark (Phase 7+).

## Dodo Payments (Phase 7)
Set `DODO_PAYMENTS_API_KEY`, `DODO_PAYMENTS_WEBHOOK_KEY`, and per-plan `DODO_PRODUCT_*` in Vercel.
Webhook URL: `https://<app>/api/webhooks/dodo` (signature required; not Clerk-protected).
