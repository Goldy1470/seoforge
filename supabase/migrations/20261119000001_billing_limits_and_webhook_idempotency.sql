alter table public.plans
  add column if not exists monthly_price_usd integer,
  add column if not exists blurb text not null default '';

insert into public.plans (id, name, monthly_price_usd, blurb, limits) values
  ('starter', 'Starter', 59, 'One site, kept healthy every week.', '{"sites":1,"pages_fetched":200,"changes_per_week":10,"new_drafts_per_month":4,"ai_citation_checks_per_month":20,"bot_events_per_month":5000,"seats":2}'::jsonb),
  ('growth', 'Growth', 99, 'More sites, more changes, more new pages.', '{"sites":3,"pages_fetched":600,"changes_per_week":40,"new_drafts_per_month":15,"ai_citation_checks_per_month":80,"bot_events_per_month":25000,"seats":5}'::jsonb),
  ('pro', 'Pro', 199, 'For teams running a portfolio of sites.', '{"sites":10,"pages_fetched":2000,"changes_per_week":120,"new_drafts_per_month":40,"ai_citation_checks_per_month":200,"bot_events_per_month":100000,"seats":15}'::jsonb),
  ('agency', 'Agency', 399, 'Client sites under your own brand.', '{"sites":50,"pages_fetched":8000,"changes_per_week":500,"new_drafts_per_month":120,"ai_citation_checks_per_month":600,"bot_events_per_month":500000,"seats":50,"white_label":true}'::jsonb)
on conflict (id) do update set
  name = excluded.name,
  monthly_price_usd = excluded.monthly_price_usd,
  blurb = excluded.blurb,
  limits = excluded.limits;

alter table public.llm_usage
  add column if not exists cost_micro bigint not null default 0;

alter table public.subscriptions
  add column if not exists customer_id text,
  add column if not exists cancel_at_period_end boolean not null default false;

create table if not exists public.dodo_webhook_events (
  event_id text primary key,
  event_type text not null,
  org_id text not null references public.orgs (id) on delete cascade,
  received_at timestamptz not null default now()
);
alter table public.dodo_webhook_events enable row level security;
revoke all on public.dodo_webhook_events from anon, authenticated;
grant all on public.dodo_webhook_events to service_role;

create or replace function public.apply_dodo_subscription_event(
  p_event_id text,
  p_event_type text,
  p_org_id text,
  p_plan_id text,
  p_status text,
  p_external_id text,
  p_customer_id text,
  p_cancel_at_period_end boolean,
  p_period_end timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_event_id is null or pg_catalog.btrim(p_event_id) = '' then
    raise exception 'event id is required';
  end if;
  if p_status not in ('active', 'trialing', 'past_due', 'cancelled', 'on_hold', 'unknown') then
    raise exception 'unsupported subscription status';
  end if;
  if not exists (select 1 from public.plans where id = p_plan_id) then
    raise exception 'unknown plan';
  end if;

  insert into public.dodo_webhook_events (event_id, event_type, org_id)
  values (p_event_id, p_event_type, p_org_id)
  on conflict (event_id) do nothing;
  if not found then
    return false;
  end if;

  insert into public.subscriptions (org_id, plan_id, status, external_id, customer_id, cancel_at_period_end, current_period_end)
  values (p_org_id, p_plan_id, p_status, p_external_id, p_customer_id, coalesce(p_cancel_at_period_end, false), p_period_end)
  on conflict (org_id) do update set
    plan_id = excluded.plan_id,
    status = excluded.status,
    external_id = coalesce(excluded.external_id, public.subscriptions.external_id),
    customer_id = coalesce(excluded.customer_id, public.subscriptions.customer_id),
    cancel_at_period_end = coalesce(p_cancel_at_period_end, public.subscriptions.cancel_at_period_end),
    current_period_end = coalesce(excluded.current_period_end, public.subscriptions.current_period_end);
  return true;
end;
$$;
revoke all on function public.apply_dodo_subscription_event(text, text, text, text, text, text, text, boolean, timestamptz) from public, anon, authenticated;
grant execute on function public.apply_dodo_subscription_event(text, text, text, text, text, text, text, boolean, timestamptz) to service_role;

create or replace function public.create_org_site_with_limit(
  p_org_id text,
  p_url text,
  p_platform text,
  p_settings jsonb
)
returns public.sites
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan_id text;
  v_limit integer;
  v_count integer;
  v_site public.sites;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_org_id));
  select plan_id into v_plan_id from public.subscriptions where org_id = p_org_id limit 1;
  if v_plan_id is null then
    insert into public.subscriptions (org_id, plan_id, status)
    values (p_org_id, 'starter', 'trialing')
    on conflict (org_id) do nothing;
    select plan_id into v_plan_id from public.subscriptions where org_id = p_org_id limit 1;
  end if;
  select coalesce((limits->>'sites')::integer, 1) into v_limit from public.plans where id = v_plan_id;
  if v_limit is null then v_limit := 1; end if;

  select * into v_site from public.sites where org_id = p_org_id and url = p_url;
  if found then
    update public.sites set platform = p_platform, settings = p_settings
    where id = v_site.id and org_id = p_org_id returning * into v_site;
    return v_site;
  end if;

  select count(*)::integer into v_count from public.sites where org_id = p_org_id and status <> 'archived';
  if v_count >= v_limit then
    raise exception 'site limit reached for plan %', v_plan_id using errcode = 'P0001';
  end if;

  insert into public.sites (org_id, url, platform, status, settings)
  values (p_org_id, p_url, p_platform, 'pending', p_settings)
  returning * into v_site;
  return v_site;
end;
$$;
revoke all on function public.create_org_site_with_limit(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.create_org_site_with_limit(text, text, text, jsonb) to service_role;
