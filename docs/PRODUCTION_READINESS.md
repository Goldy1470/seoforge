# Production readiness

Status: security and request-admission foundation implemented; deployment remains gated.

## Local and hosted boundaries

Local mode is intended for a single trusted operator on loopback. Do not expose it
to the internet. For a future hosted deployment set SEOFORGE_DEPLOYMENT_MODE=hosted
and supply SEOFORGE_OPERATOR_TOKEN from a secret manager (at least 32 unpredictable
characters). Nothing in this change modifies the current .env or starts a deployment.

Hosted mode requires the token in an Authorization: Bearer header for operator
console, report, export, bot-connection and execution routes. It is a separate
credential from customer API keys. An invalid deployment mode or missing operator
token fails closed. Marketing GET/HEAD pages stay public. The tenant API and bot
ingest retain their own authentication. Public POST /scan stays disabled until it
has a genuinely isolated site execution context. Operator access requires an admin
client or an authenticated reverse proxy; a browser login is not implemented here.

## Request quotas

The tenant API reserves a request unit with one conditional SQL upsert before
execution. Competing SQLite connections cannot exceed the monthly request limit.
Successful work keeps its reservation. Exceptions and explicitly failed/incomplete
results release it, using the original month even across rollover. Unknown plan
names fail closed. These units are request counts, not provider-dollar budgets.

Crash reconciliation and durable reservations are not implemented: process death
after admission can leave a counted request. Do not bill provider spend from this
counter. Postgres SQL and row-shape behavior have offline contract coverage; live
Postgres integration and load testing remain required before production use.

## Observability

Responses carry a generated X-Request-ID. The rankra.requests logger emits request
ID, method, route template, status and elapsed milliseconds. It omits authorization,
request bodies, query strings, concrete route parameters and customer identities.
Unexpected engine exceptions return generic errors rather than exception text.
Configure application logging in the hosting environment to collect these records.

## Remaining release gates, in implementation order

1. Tenant site, exports and provider-credential isolation across every engine path.
2. Durable jobs: idempotent enqueue, leases, bounded retries, cancellation, crash recovery.
3. Provider contracts: validated responses, provenance/freshness, atomic spend budgets.
4. Live Postgres integration tests, contention tests, migrations, backup and restore drill.
5. Hosted login, onboarding, plan entitlements and payment webhook verification.
6. Fresh Northwind acceptance across all connected providers, applied fixes and recrawl.
7. Controlled pilot: alerting, latency/error targets, privacy/retention and incident runbook.

Do not treat the hosted authentication switch as a certification of deployment safety.

## Verification — 2026-10-28

Full offline suite: 523 passed. Focused production-boundary, tenant API and directory tests: 39 passed. SQLite concurrency was exercised with independent connections; PostgreSQL behavior has mock contract coverage only. No hosted deployment or live PostgreSQL validation was performed.

