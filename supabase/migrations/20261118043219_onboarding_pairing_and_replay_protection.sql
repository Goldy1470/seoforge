create table public.site_pairing_codes (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs(id) on delete cascade,
  site_id uuid not null references public.sites(id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.site_pairing_codes enable row level security;
create index site_pairing_codes_expiry_idx on public.site_pairing_codes(expires_at);

create table public.site_request_nonces (
  site_id uuid not null references public.sites(id) on delete cascade,
  nonce text not null,
  seen_at timestamptz not null default now(),
  primary key(site_id, nonce)
);
alter table public.site_request_nonces enable row level security;
create index site_request_nonces_seen_idx on public.site_request_nonces(seen_at);

create or replace function public.consume_site_pairing_code(p_code_hash text)
returns table(org_id text, site_id uuid, site_url text)
language sql
security definer
set search_path = ''
as $$
  update public.site_pairing_codes c
  set consumed_at = now()
  from public.sites s
  where c.code_hash = p_code_hash
    and c.site_id = s.id
    and c.consumed_at is null
    and c.expires_at > now()
  returning c.org_id, c.site_id, s.url;
$$;
revoke all on function public.consume_site_pairing_code(text) from public, anon, authenticated;
grant execute on function public.consume_site_pairing_code(text) to service_role;

create or replace function public.store_site_connection_secret(p_secret text)
returns text
language sql
security definer
set search_path = ''
as $$
  select vault.create_secret(p_secret)::text;
$$;
revoke all on function public.store_site_connection_secret(text) from public, anon, authenticated;
grant execute on function public.store_site_connection_secret(text) to service_role;

create or replace function public.delete_site_connection_secret(p_secret_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from vault.secrets where id::text = p_secret_id;
  return found;
end;
$$;
revoke all on function public.delete_site_connection_secret(text) from public, anon, authenticated;
grant execute on function public.delete_site_connection_secret(text) to service_role;
-- One connector row per site/provider, including revoked rows, makes reconnect atomic.
with ranked as (
  select id, row_number() over (partition by site_id, connector_type order by created_at desc, id desc) as rn
  from public.site_connections
)
update public.site_connections sc
set status = 'revoked', vault_secret_id = null
from ranked r
where sc.id = r.id and r.rn > 1;
create unique index if not exists site_connections_site_connector_uidx
  on public.site_connections(site_id, connector_type);

create or replace view public.experiment_results
with (security_invoker = true) as
select
  experiment,
  variant,
  count(distinct visitor_id) filter (where event = 'exposure') as visitors,
  count(distinct visitor_id) filter (where event = 'signup_click') as signup_clicks,
  count(distinct visitor_id) filter (where event = 'bundle_click') as bundle_clicks,
  round(100.0 * count(distinct visitor_id) filter (where event = 'signup_click')
    / nullif(count(distinct visitor_id) filter (where event = 'exposure'), 0), 1) as signup_click_rate_pct,
  count(distinct visitor_id) filter (where event = 'signup_completed') as signup_completions
from public.experiment_events
group by experiment, variant;
