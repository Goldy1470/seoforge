-- RLS helpers: Clerk org in JWT (Supabase third-party auth)
create or replace function public.jwt_org_id()
returns text
language sql
stable
as $$
  select coalesce(auth.jwt() ->> 'org_id', auth.jwt() ->> 'orgId');
$$;

create or replace function public.jwt_org_role()
returns text
language sql
stable
as $$
  select coalesce(auth.jwt() ->> 'org_role', auth.jwt() ->> 'orgRole', 'org:member');
$$;

create or replace function public.is_org_admin()
returns boolean
language sql
stable
as $$
  select public.jwt_org_role() in ('org:admin', 'admin');
$$;

-- Caller org + agency-managed client orgs
create or replace function public.visible_org_ids()
returns setof text
language sql
stable
security definer
set search_path = public
as $$
  select public.jwt_org_id() as id
  where public.jwt_org_id() is not null
  union
  select o.id
  from public.orgs o
  where o.parent_agency_org_id = public.jwt_org_id();
$$;

alter table public.orgs enable row level security;
alter table public.sites enable row level security;
alter table public.site_connections enable row level security;
alter table public.agent_runs enable row level security;
alter table public.site_changes enable row level security;
alter table public.approvals enable row level security;
alter table public.reports enable row level security;
alter table public.outcomes enable row level security;
alter table public.opportunities enable row level security;
alter table public.monitors enable row level security;
alter table public.alerts enable row level security;
alter table public.provider_costs enable row level security;
alter table public.llm_usage enable row level security;
alter table public.subscriptions enable row level security;
alter table public.plans enable row level security;
alter table public.branding enable row level security;
alter table public.ai_citation_checks enable row level security;
alter table public.bot_connections enable row level security;
alter table public.bot_events enable row level security;
alter table public.bot_daily enable row level security;
alter table public.audit_log enable row level security;

-- orgs: see self + client orgs if agency
create policy orgs_select on public.orgs for select
  using (id in (select public.visible_org_ids()));

create policy orgs_insert on public.orgs for insert
  with check (id = public.jwt_org_id() or parent_agency_org_id = public.jwt_org_id());

create policy orgs_update on public.orgs for update
  using (id in (select public.visible_org_ids()))
  with check (id in (select public.visible_org_ids()));

-- generic tenant tables
do $$
declare
  t text;
begin
  foreach t in array array[
    'sites', 'agent_runs', 'site_changes', 'reports',
    'outcomes', 'opportunities', 'monitors', 'alerts', 'ai_citation_checks',
    'bot_connections', 'bot_events', 'bot_daily'
  ]
  loop
    execute format(
      'create policy %I_select on public.%I for select using (org_id in (select public.visible_org_ids()))',
      t, t
    );
    execute format(
      'create policy %I_insert on public.%I for insert with check (org_id in (select public.visible_org_ids()))',
      t, t
    );
    execute format(
      'create policy %I_update on public.%I for update using (org_id in (select public.visible_org_ids()))',
      t, t
    );
    execute format(
      'create policy %I_delete on public.%I for delete using (org_id in (select public.visible_org_ids()))',
      t, t
    );
  end loop;
end $$;

-- owner-only (billing, secrets, approvals)
create policy site_connections_admin on public.site_connections for all
  using (org_id in (select public.visible_org_ids()) and public.is_org_admin())
  with check (org_id in (select public.visible_org_ids()) and public.is_org_admin());

create policy approvals_rw on public.approvals for all
  using (org_id in (select public.visible_org_ids()))
  with check (org_id in (select public.visible_org_ids()) and (
    public.is_org_admin() or status = 'pending'
  ));

create policy subscriptions_admin on public.subscriptions for all
  using (org_id in (select public.visible_org_ids()) and public.is_org_admin())
  with check (org_id in (select public.visible_org_ids()) and public.is_org_admin());

create policy provider_costs_select on public.provider_costs for select
  using (org_id in (select public.visible_org_ids()) and public.is_org_admin());

create policy llm_usage_select on public.llm_usage for select
  using (org_id in (select public.visible_org_ids()) and public.is_org_admin());

create policy branding_admin on public.branding for all
  using (org_id in (select public.visible_org_ids()) and public.is_org_admin())
  with check (org_id in (select public.visible_org_ids()) and public.is_org_admin());

create policy audit_log_select on public.audit_log for select
  using (org_id in (select public.visible_org_ids()) and public.is_org_admin());

-- plans: readable by any authenticated org member
create policy plans_read on public.plans for select
  using (public.jwt_org_id() is not null);
