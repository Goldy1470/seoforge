-- Rankra core schema (Phase 2)
create extension if not exists "pgcrypto";

create type public.org_type as enum ('customer', 'agency');
create type public.site_status as enum ('pending', 'active', 'paused', 'archived');
create type public.run_status as enum ('pending', 'running', 'waiting_approval', 'completed', 'failed', 'aborted');
create type public.change_status as enum ('draft', 'applied', 'reverted', 'failed');
create type public.approval_status as enum ('pending', 'approved', 'rejected', 'expired');
create type public.risk_tier as enum ('AUTO', 'APPROVAL', 'NEVER');

create table public.orgs (
  id text primary key,
  type public.org_type not null default 'customer',
  parent_agency_org_id text references public.orgs (id) on delete set null,
  name text not null,
  created_at timestamptz not null default now()
);

create index orgs_parent_agency_idx on public.orgs (parent_agency_org_id);

create table public.sites (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs (id) on delete cascade,
  url text not null,
  platform text,
  status public.site_status not null default 'pending',
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (org_id, url)
);

create table public.site_connections (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs (id) on delete cascade,
  site_id uuid not null references public.sites (id) on delete cascade,
  connector_type text not null,
  vault_secret_id text,
  status text not null default 'disconnected',
  created_at timestamptz not null default now()
);

create table public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs (id) on delete cascade,
  site_id uuid not null references public.sites (id) on delete cascade,
  status public.run_status not null default 'pending',
  step text,
  payload jsonb not null default '{}'::jsonb,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.site_changes (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs (id) on delete cascade,
  site_id uuid not null references public.sites (id) on delete cascade,
  run_id uuid references public.agent_runs (id) on delete set null,
  risk_tier public.risk_tier not null,
  status public.change_status not null default 'draft',
  before_snapshot jsonb,
  after_snapshot jsonb,
  reason text,
  created_at timestamptz not null default now()
);

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs (id) on delete cascade,
  site_id uuid not null references public.sites (id) on delete cascade,
  change_id uuid references public.site_changes (id) on delete cascade,
  status public.approval_status not null default 'pending',
  requested_by text,
  decided_by text,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs (id) on delete cascade,
  site_id uuid not null references public.sites (id) on delete cascade,
  kind text not null,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

create table public.outcomes (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs (id) on delete cascade,
  site_id uuid not null references public.sites (id) on delete cascade,
  change_id uuid references public.site_changes (id) on delete set null,
  metric text not null,
  before_value numeric,
  after_value numeric,
  verdict text,
  measured_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.opportunities (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs (id) on delete cascade,
  site_id uuid not null references public.sites (id) on delete cascade,
  title text not null,
  score numeric,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.monitors (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs (id) on delete cascade,
  site_id uuid not null references public.sites (id) on delete cascade,
  kind text not null,
  config jsonb not null default '{}'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs (id) on delete cascade,
  site_id uuid references public.sites (id) on delete cascade,
  severity text not null,
  message text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.provider_costs (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs (id) on delete cascade,
  site_id uuid references public.sites (id) on delete set null,
  provider text not null,
  operation text not null,
  cost_micro bigint not null default 0,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.llm_usage (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs (id) on delete cascade,
  site_id uuid references public.sites (id) on delete set null,
  model text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  created_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs (id) on delete cascade,
  plan_id text not null,
  status text not null,
  external_id text,
  current_period_end timestamptz,
  created_at timestamptz not null default now()
);

create table public.plans (
  id text primary key,
  name text not null,
  limits jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.branding (
  org_id text primary key references public.orgs (id) on delete cascade,
  logo_url text,
  primary_color text,
  sender_name text,
  report_footer text,
  updated_at timestamptz not null default now()
);

create table public.ai_citation_checks (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs (id) on delete cascade,
  site_id uuid not null references public.sites (id) on delete cascade,
  query text not null,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.bot_connections (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs (id) on delete cascade,
  site_id uuid not null references public.sites (id) on delete cascade,
  source text not null,
  secret_hash text not null,
  created_at timestamptz not null default now()
);

create table public.bot_events (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs (id) on delete cascade,
  site_id uuid not null references public.sites (id) on delete cascade,
  bot_key text,
  path text,
  payload jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);

create table public.bot_daily (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs (id) on delete cascade,
  site_id uuid not null references public.sites (id) on delete cascade,
  day date not null,
  totals jsonb not null default '{}'::jsonb,
  unique (site_id, day)
);

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs (id) on delete cascade,
  actor_id text,
  action text not null,
  target_type text,
  target_id text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index sites_org_id_idx on public.sites (org_id);
create index agent_runs_site_idx on public.agent_runs (site_id, created_at desc);
create index site_changes_site_idx on public.site_changes (site_id, created_at desc);
