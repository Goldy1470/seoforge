# Rankra — decisions (seed Phase 0)

D-001: Rankra product; Python `seoforge` lives in `/legacy` only.
D-002: Next.js + Vercel AI SDK + Anthropic `claude-opus-5-5`; Clerk; Supabase RLS; Trigger.dev; treg.to; Composio GSC/GA4; Dodo billing.
D-003: AUTO / APPROVAL / NEVER tiers; ChangeLog + revert; dry-run default; kill switches; no causation in reports.
D-004: No live external calls in tests; adapter interfaces data.*/google.*/site.*/billing.*
D-005: WordPress → Shopify → Webflow → Wix → GitHub; else report mode.
D-006–D-007: treg catalog + Composio actions documented before Phase 3 code (open).

D-008: Clerk session JWT exposes `org_id` + `org_role` for Supabase RLS (`jwt_org_id`, `is_org_admin`). Agency orgs see child orgs via `orgs.parent_agency_org_id`.

## Phase 3 — treg.to catalog (documented, not called in CI)

Base: `POST https://treg.to/call/<endpoint-id>` with `X-Treg-Token`, optional `X-Treg-Route-Max-Cost` (microdollars), `X-Treg-Meta: customer=<org>,site=<site>`. Cost in response header `X-Treg-Cost-Micro` → `provider_costs`. Catalog lookup (no auth): `GET https://treg.to/catalog/endpoints/<id>`.

| Operation | treg endpoint id | Floor price (platform key) |
|-----------|------------------|----------------------------|
| Keyword volume (≤1000 kw) | `dataforseo.google.keywords.volume` | $0.09/call |
| Keyword ideas | `dataforseo.google.keywords.ideas` | $0.012+ |
| Organic SERP | `dataforseo.google.serp.organic` | $0.002+ |
| Domain ranked keywords | `dataforseo.google.domain.ranked_keywords` | $0.012+ |
| Backlinks summary | `dataforseo.web.backlinks.summary` | $0.024+ |
| Backlink competitors | `dataforseo.web.backlinks.competitors` | $0.024+ |
| On-page single URL audit | `dataforseo.web.page.audit` | $0.00015/page (no JS render) |
| AI Overview / AI Mode citations | `serpapi.x.google-ai-mode` or `anyapi.google.serp.ai_overview` | $0.0015–$0.015/success (vendor-dependent) |

**Site crawl:** `dataforseo.web.page.audit` exists on treg (per-page, not full-site crawl). Full multi-page crawl remains Rankra `site.*` + core parse until a dedicated crawl endpoint is chosen.

**Fallback:** Direct DataForSEO v3 Basic auth behind `DataForSeoProvider` implementing the same `DataProvider` interface (BYOK).

## Phase 3 — Composio (GSC + GA4)

- Composio `user_id` = Clerk `org_id`.
- **GSC** (`GOOGLE_SEARCH_CONSOLE`, 14 actions): Rankra uses `SEARCH_ANALYTICS_QUERY`, `INSPECT_URL`, `LIST_SITEMAPS`, `SUBMIT_SITEMAP`, `LIST_SITES`, `GET_SITE`. Gaps: default OAuth scopes may exclude `siteverification` — add scopes before `GET_SITE_VERIFICATION_TOKEN` / `VERIFY_SITE`.
- **GA4** (`GOOGLE_ANALYTICS`, 84 actions): Rankra uses `RUN_REPORT`, `GET_METADATA`, `RUN_REALTIME_REPORT`. **Gap:** “AI referral traffic” has no single dedicated action — implement via `RUN_REPORT` with `sessionDefaultChannelGroup` / `sessionSource` filters; validate dimension compatibility with `CHECK_COMPATIBILITY` per property.
- Write actions (create property, send events) are **not** exposed to the agent (read-only tool surface).

D-009: WordPress auth = per-site `rankra_signing_secret` (auto-generated on activate); Rankra app stores secret in Supabase Vault via `site_connections`. Pairing UI in Phase 6.

D-010: Agent planner model id `claude-opus-5-5` via Vercel AI SDK; Trigger.dev v4 (`@trigger.dev/sdk`); approval waits use `wait.forToken` in Phase 6.

D-011: Dodo Payments for subscriptions; Clerk `org_id` in checkout metadata + webhook sync to `public.subscriptions`; Standard Webhooks HMAC verification; agent/connector writes gated on `active`/`trialing` + plan usage meters.

D-012: Shopify writes via hosted app + Admin GraphQL only; JSON-LD and llms.txt require theme app extension (skipped in connector); redirects use `urlRedirectCreate` at APPROVAL tier; per-shop signing secret like WordPress.

D-013: Webflow via Data API v2 only; JSON-LD through page `custom_code`; site-wide publish after approval queue; robots/llms skipped when API has no safe write.

D-014: Wix writes limited to Item SEO Tags API (full tag list replace); llms + redirects skipped with report-mode instructions; product alt verified per store.

D-015: GitHub path never commits to default branch; all site changes via `rankra/*` branch + PR; hosted app uses GitHub App (contents + pull_requests write).

D-016: Report mode is the default for unsupported CMS + marketing lead magnet; bundles are deterministic offline files; live URL fetch reserved for production scan (not CI).

D-017: AI citations via treg AIO + official API answer checks only; UI labels API answers; monthly caps enforced per plan; weak states feed agent opportunities.

D-018: Agent persistence uses explicit `org_id` filters in every repository call, including service-role access. Change rows are created in `pending` state before a connector write and use `(org_id, run_id + opportunity_id + field)` idempotency keys; run payload, usage, limits, and step are stored together for restart recovery.

D-019: Site context reads are organization-scoped. The service-only Vault RPC reads one secret id from `vault.decrypted_secrets`, runs with a fixed empty search path, and grants execution only to `service_role`. Search Console comparisons use two complete 28-day windows ending three days behind UTC today; missing metrics remain null.

D-020: Site observations prefer connector URLs and sitemap URLs with Search Console impressions, deduplicate on canonical URL, and cap page fetches and optional Treg market queries by run and plan budgets. Market lookups are disabled unless a market location is configured.

D-021: Findings map to one-field opportunities, scored by impact per effort with traffic and page-importance weighting. Open opportunities deduplicate by site, target page, field, and type; first-seen time survives refreshes, while protected paths and owner-excluded topics are filtered before planner input.

D-022: Planner output uses Vercel AI SDK structured generation and contains only selected opportunity ids, plain-language reasons, and optional text values. Target, field, action, and risk tier are reconstructed deterministically from the stored candidate; generated text is checked against length, repetition, source claims, and detected page language. If no Anthropic key or token budget is available, the run uses score-ranked report-only candidates.

D-023: Every write requires a scoped pending change row before calling the site connector. Dry runs end at preview status; approval-tier changes are staged only through an explicit connector draft capability and otherwise remain proposal-only. Post-write checks use safeFetch and auto-revert failed status, indexing, or structured-data checks. Undo uses the stored platform change id and is idempotent.

D-024: Owner pages read tenant data through repositories scoped to the Clerk organization. Mutation actions independently verify an owner/admin role and re-read the target row in that organization; client-submitted objects never determine ownership. App navigation uses the marketing paper/ink/lime palette and adapts to narrow screens.

D-025: Local WordPress E2E uses `@wordpress/env` with a local-only fixture signing key, Yoast SEO, and local Supabase. The test injects a deterministic planner, runs the actual weekly cycle with writes enabled, persists run/change rows, and verifies connector writes, draft-only proposals, replay idempotency, and undo without calling vendor APIs.

D-026: Plan ids, prices, descriptions, and usage caps are defined in the TypeScript plan catalog used by marketing and billing; the migration seeds the matching database catalog. Dodo event ids are claimed transactionally with subscription upserts. Trial and past-due runs produce reports with all site writes paused. LLM cost entries use explicit configurable token rates and are estimates.

D-027: Public audit requests use atomic Supabase IP/global rate windows and concurrency leases with short-lived URL-hash cache entries; production fails closed when shared guard storage is unavailable. Weekly runs persist sanitized page summaries for 30 days, experiment events expire after 180 days, and site change history is retained. Structured runtime logs contain generated request IDs and safe identifiers only; production core environment is validated at startup.

D-028: CI validates the production Next.js build using dummy non-secret values for required startup configuration and type-checks Trigger.dev jobs using the app-installed TypeScript compiler. Local editor/agent skill artifacts remain untracked and are excluded by the root .gitignore.


D-029: Business profile fields live as validated snake_case values in org-scoped sites.settings. Important pages receive a scoring boost after canonical URL normalization; competitor domains are normalized and duplicates rejected. Onboarding may prefill the business summary from a safe, same-site homepage fetch and remains skippable. Owner-entered profile data is delimited and escaped as untrusted planner reference data.

D-030: Pilot notifications and product events are first-party Supabase data keyed by org. Per-user notification preferences apply to weekly and approval email; critical site alerts bypass opt-outs. Approval links are signed, authenticated, and expire after 24 hours. Delivery state is stored with the report, run, or alert, and mail failures do not fail the agent job.

D-031: API answer citation checks use the installed AI SDK Anthropic `webSearch_20250305` hosted tool with `maxUses: 2`; source URLs come from SDK source results. The requested model id is centralized as `claude-haiku-5-5`, token/search costs are recorded, and plan checks count one source-query record per check. Tests inject the generator and make no live calls.

D-032: GA4 comparisons use the same complete current/previous reporting windows as outcome measurement, classify AI referrals using `ai_sources.json`, and suppress conversion counts when a period has fewer than 10 measured sessions. Settings discover properties and configured key events from the verified Analytics account. Mature change outcomes store per-page event counts in the same before/after windows as clicks and show those movements in the dashboard and weekly report.

D-033: The preview apply action is owner/admin-only, requires an active paid subscription, selects only stored AUTO preview rows, rechecks the page's current value, respects protected paths and site pause, then records an audit row. Staging smoke rejects production-looking targets/credentials, caps estimated model usage at $1, and requires explicit approval plus `--run-live`; no live smoke has been run.

D-034: Internal pilot analytics use a unique `(org_id, idempotency_key)` constraint; admin reporting is restricted to `RANKRA_INTERNAL_ADMIN_USER_IDS`. Anonymous A/B events remain separate from org-scoped product events. Weekly feedback is recorded per report and Clerk user.

D-035: GSC and GA4 OAuth returns are only recorded after the server confirms an ACTIVE Composio connected account for the signed-in organization and configured auth profile. GSC emits `gsc_connected` after its org-scoped site connection is saved.

D-036: The hosted citation checker keeps the Prompt 16 requested `claude-haiku-5-5` id centralized, but Anthropic's current official active-model documentation does not list that id and lists Haiku 4.5 instead. Do not claim provider availability or verified prices until a no-customer staging check confirms the configured account/model and returned usage metadata; the live smoke remains owner-approved only.
