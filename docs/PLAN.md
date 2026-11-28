# Rankra — build plan

Product: **Rankra** — weekly AI SEO agent that applies safe fixes with guardrails.

After each phase: tests green → commit → docs → **stop** until you say **continue**.

## Phase 0 — Foundation [done]
- [x] `/legacy` (Python seoforge, read-only)
- [x] Repo layout + Next.js `/app` + Vitest + ESLint
- [x] CI: legacy pytest + app lint/test
- [x] `docs/PLAN.md`, `docs/DECISIONS.md`, `SECURITY.md`, `deploy.md` stubs

## Phase 1 — Core port (`/app/lib/core`) [done]
- [x] Phase 1.1 — 34 rubric signals + scorer
## Phase 2 — Supabase + Clerk orgs/RLS [done]
- Prompt 1 completion: tenant-scoped repositories, resumable persisted agent runs,
  and an idempotent change log are implemented; integration isolation checks run
  when local Supabase test credentials are configured.
## Phase 3 — Tool layer (`data.*`, `google.*`, `site.*`, `billing.*`) [done]
## Phase 4 — WordPress connector [done]
## Phase 5 — Agent + Trigger.dev jobs [done]
- Runtime completion Prompt 2: real per-site context and observation are now
  wired into the weekly task; content fetches are capped by plan/run budgets.
## Phase 6 — App UI + onboarding + email [done]
## Phase 7 — Dodo billing [done]
## Phase 8 — Shopify [done]
## Phase 9 — Webflow [done]
## Phase 10 — Wix [done]
## Phase 11 — GitHub PR connector [done]
## Phase 12 — Report mode [done]
## Phase 13 — AI citation tracking [done]
## Phase 14 — Bot log ingest
## Phase 15 — Agency white-label
## Phase 16 — Hardening (no deploy)

After the runtime completion prompts: **Phase 14** — Bot log ingest.

## Runtime completion prompts
- [x] Prompt 1 — Persist agent runs and change logs in Supabase.
- [x] Prompt 2 — Observe real site pages and Search Console data.
- [x] Prompt 3 — Turn findings into ranked opportunities.
- [x] Prompt 4 — Add structured Claude planning with deterministic proposal validation and a no-key report-only fallback.
- [x] Prompt 5 — Apply changes with write-ahead logging, guarded approvals, safety checks, and undo.
- [x] Prompt 6 — Show scoped owner data, approvals, change history, and site settings.
- [x] Prompt 7 — Measure outcomes and send weekly reports.
- [x] Prompt 8 — Schedule resumable weekly and daily agent runs.
- [x] Prompt 9 — Complete self-serve WordPress onboarding and pairing.
- [x] Prompt 10 — Add local WordPress/Yoast end-to-end coverage (local E2E passed twice consecutively, including write, draft-only, replay, and undo checks).

### Phase 1 notes
- Pure TS modules + Vitest under `app/lib/core`.
- Full 34 rubric deterministic signals: **Phase 1.1** (scoring shell + data in place; evaluators port next).
- Async safe-fetch HTTP hops: stubbed in TS (URL/IP checks ported); full fetch in Phase 3 tool layer.
- [x] Prompt 11 — Enforce billing plans, subscription states, usage limits, seats, and internal cost reporting.
- [ ] Prompt 12 — Harden public endpoints, runtime logging, retention, and production configuration (do not deploy).
- [x] Prompt 12 — Harden public fetches, proxy auth, structured logging, data retention, startup configuration, and 500-site scheduling.

## Post-prompt fixes (2026-11-27)
- [x] Weekly report is emailed to org admins after each run (once per report; failures recorded, never fail the run).
- [x] Past-due subscriptions keep weekly and "Run now" reports, with site writes paused.
- [x] AI citation tracking uses only real sources (treg.to AI Overviews, Search Console queries, owner-tracked questions); no fake data on the production path. API-answer checks stay off until a real checker exists.


## Round 2 — pilot readiness
- [~] Prompt 13 — local app, Trigger.dev, Python, connector, and WordPress PHPUnit checks pass; app lint enforces zero warnings and production build passes. The WordPress PHPUnit invocation and Composer PHP 8.2 platform lock now match CI. Push/PR and GitHub Actions verification remain pending explicit transfer approval.

- [x] Prompt 14 — validated business profiles in settings and onboarding; planner context and important-page ranking use the saved profile.
- [x] Prompt 15 — batched approvals, critical alert email bypass/dedupe, per-user preferences, feedback links, and delivery records are wired and covered by tests.
- [~] Prompt 16 — official Anthropic hosted search is wired to manual and weekly checks with source URLs, per-question usage/costs, plan caps, and the required label. The requested model id is absent from Anthropic's current active-model list; confirm provider availability and exact usage metadata in staging before relying on live checks.
- [~] Prompt 17 — authenticated GA4 OAuth verification, account-derived property/key-event selection, aligned windows, traffic classification, low-sample wording, and per-change GA4 deltas in dashboard/weekly reporting are added. Daily outcome measurement is capped at 20 changes. Provider setup and returned metadata need staging confirmation.
- [~] Prompt 18 — isolated staging setup, production-refusal checks, and the end-to-end org/pair/run/apply/revert/email smoke script are implemented and tested. The live run remains behind the explicit owner approval gate.
- [~] Prompt 19 — stored previews, active-plan guarded writes, live before-value rechecks, checkout return, per-change selection persistence, and app-wide owner-facing empty/error states are added. A local Edge DevTools render at 375×812 confirms the public hero, copy, form, and work-log fit without document overflow. The authenticated 375px sweep across app pages remains incomplete because no Clerk session or browser UI automation is available here.
- [x] Prompt 20 — first-party events, verified GSC connection instrumentation, page-level admin authorization, org-level pilot/A-B metrics, report feedback, outsider denial, and empty-data rendering are covered.

Round 2 remaining external gates: Prompt 13 push/PR was rejected by automatic review because the broad completion request did not authorize transferring the repository. Do not retry without explicit approval for `https://github.com/Goldy1470/seoforge.git` and target `master`. Prompt 18 live staging smoke is fully prepared but requires explicit approval for staging API calls, a test email, and up to $1.00 estimated model usage.
