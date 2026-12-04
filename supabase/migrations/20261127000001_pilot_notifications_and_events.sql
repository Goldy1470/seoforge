create table public.notification_preferences (
  org_id text not null references public.orgs(id) on delete cascade,
  user_id text not null,
  weekly_report_enabled boolean not null default true,
  approval_email_enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
alter table public.notification_preferences enable row level security;
create policy notification_preferences_self on public.notification_preferences for all
  using (org_id = public.jwt_org_id() and user_id = auth.jwt() ->> 'sub')
  with check (org_id = public.jwt_org_id() and user_id = auth.jwt() ->> 'sub');

create table public.product_events (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs(id) on delete cascade,
  site_id uuid references public.sites(id) on delete set null,
  event_name text not null check (event_name in ('signed_up','site_connected','gsc_connected','first_preview_ready','first_change_applied','approval_decided','change_undone','subscription_started','subscription_cancelled')),
  idempotency_key text not null,
  user_id text,
  properties jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  unique (org_id, idempotency_key)
);
create index product_events_org_time_idx on public.product_events(org_id, occurred_at desc);
alter table public.product_events enable row level security;
create policy product_events_org_admin on public.product_events for select
  using (org_id in (select public.visible_org_ids()) and public.is_org_admin());
create policy product_events_insert on public.product_events for insert
  with check (org_id = public.jwt_org_id());

create table public.report_feedback (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs(id) on delete cascade,
  report_id uuid not null references public.reports(id) on delete cascade,
  user_id text not null,
  useful boolean not null,
  created_at timestamptz not null default now(),
  unique (report_id, user_id)
);
alter table public.report_feedback enable row level security;
create policy report_feedback_org_admin on public.report_feedback for all
  using (org_id in (select public.visible_org_ids()) and public.is_org_admin())
  with check (org_id = public.jwt_org_id());
