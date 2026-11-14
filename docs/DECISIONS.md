# Rankra — decisions (seed Phase 0)

D-001: Rankra product; Python `seoforge` lives in `/legacy` only.
D-002: Next.js + Vercel AI SDK + Anthropic `claude-opus-5-5`; Clerk; Supabase RLS; Trigger.dev; treg.to; Composio GSC/GA4; Dodo billing.
D-003: AUTO / APPROVAL / NEVER tiers; ChangeLog + revert; dry-run default; kill switches; no causation in reports.
D-004: No live external calls in tests; adapter interfaces data.*/google.*/site.*/billing.*
D-005: WordPress → Shopify → Webflow → Wix → GitHub; else report mode.
D-006–D-007: treg catalog + Composio actions documented before Phase 3 code (open).

D-008: Clerk session JWT exposes `org_id` + `org_role` for Supabase RLS (`jwt_org_id`, `is_org_admin`). Agency orgs see child orgs via `orgs.parent_agency_org_id`.
