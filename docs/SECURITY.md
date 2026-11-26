# Security and operations

## Authentication, tenancy, and secrets

- Clerk authenticates the app. Route handlers that mutate organization data also resolve the active Clerk organization and check owner/admin roles; the proxy only provides the early route gate.
- Tenant repositories include an explicit `org_id` predicate even when they use the Supabase service role. RLS is enabled on tenant tables and service-only operational tables have no `anon` or `authenticated` grants.
- CMS, OAuth, and webhook credentials are stored in Supabase Vault. The app resolves a Vault secret only through the service-only RPC and never returns it to a browser.
- WordPress and platform connector requests use HMAC-SHA256 over timestamp, nonce, method, path, and body hash. The receiver rejects stale timestamps outside five minutes and records nonces to reject replays. Connector routes use a fixed operation allowlist.

## SSRF and outbound fetches

- Public URL inputs are restricted to HTTP and HTTPS. DNS answers are checked against public address ranges and the selected address is pinned for the request; redirects are revalidated and repinned at every hop.
- The report audit and bundle endpoints do not follow arbitrary protocols or send credentials from the Rankra environment. Responses have byte, time, redirect, and content-type limits.
- `/api/report/audit`, `/api/report/bundle`, and `/api/onboarding/detect` share atomic Supabase fixed-window budgets: 10 requests per minute per hashed IP and 300 requests per minute globally. Public outbound fetches use 20 distributed leases at most and cache successful results for ten minutes. Cache keys are SHA-256 URL hashes; raw client IP addresses are not stored.
- These routes cap JSON bodies at 512 KiB. Production fails closed if the shared Supabase limiter is unavailable. Local development uses a process-local fallback.

## Webhooks and replay protection

- Dodo webhooks are verified against the raw request bytes using Standard Webhooks headers before parsing. Subscription upserts and event-id claims run in one SQL transaction, so retries do not duplicate changes.
- Connector requests use five-minute timestamp windows and persisted nonce replay protection. Dodo event IDs are retained for event audit and duplicate detection.

## Data retention

- Sanitized page observations are retained for 30 days. Anonymous experiment events are retained for 180 days. Site change rows and their before/after values remain for the life of the customer account.
- The daily Trigger.dev retention task deletes expired snapshots/events, expired public-fetch cache entries, leases, and rate-limit buckets. It does not delete site change history.

## Logging and incident review

- Errors emit JSON with a generated request ID, route, optional organization/run IDs, and error class. Error messages, stack traces, request bodies, page contents, tokens, and provider secrets are not logged.
- Vercel and Trigger.dev runtime logs are the current error-tracking sink. Alert on `event=application_error`, `route`, and `requestId`; no third-party error-tracking DSN is configured in this repository.
- The internal cost ledger is restricted to the server-side allowlist in `RANKRA_INTERNAL_ADMIN_USER_IDS`.
