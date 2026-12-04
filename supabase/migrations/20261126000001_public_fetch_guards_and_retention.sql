create table if not exists public.public_request_windows (
  bucket_key text not null,
  window_start timestamptz not null,
  request_count integer not null default 0,
  primary key (bucket_key, window_start)
);

create table if not exists public.public_fetch_leases (
  lease_id uuid primary key,
  expires_at timestamptz not null
);

create table if not exists public.public_fetch_cache (
  url_hash text primary key,
  payload jsonb not null,
  expires_at timestamptz not null
);

create table if not exists public.page_snapshots (
  id uuid primary key default gen_random_uuid(),
  org_id text not null references public.orgs(id) on delete cascade,
  site_id uuid not null references public.sites(id) on delete cascade,
  captured_at timestamptz not null default now(),
  snapshot jsonb not null
);
create index if not exists page_snapshots_retention_idx on public.page_snapshots (captured_at);
create index if not exists page_snapshots_site_idx on public.page_snapshots (org_id, site_id, captured_at desc);

alter table public.public_request_windows enable row level security;
alter table public.public_fetch_leases enable row level security;
alter table public.public_fetch_cache enable row level security;
alter table public.page_snapshots enable row level security;
revoke all on public.public_request_windows, public.public_fetch_leases, public.public_fetch_cache, public.page_snapshots from anon, authenticated;
grant all on public.public_request_windows, public.public_fetch_leases, public.public_fetch_cache, public.page_snapshots to service_role;

create or replace function public.rate_limit_public_request(
  p_ip_key text,
  p_now timestamptz,
  p_window_seconds integer,
  p_ip_limit integer,
  p_global_limit integer
)
returns table (allowed boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window timestamptz;
  v_ip_count integer;
  v_global_count integer;
begin
  if p_window_seconds < 1 or p_ip_limit < 1 or p_global_limit < 1 or p_ip_key = '' then
    raise exception 'invalid public rate-limit parameters';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('public-request-rate-limit'));
  v_window := pg_catalog.to_timestamp(pg_catalog.floor(extract(epoch from p_now) / p_window_seconds) * p_window_seconds);
  insert into public.public_request_windows (bucket_key, window_start, request_count)
  values ('global', v_window, 1)
  on conflict (bucket_key, window_start) do update set request_count = public.public_request_windows.request_count + 1
  returning request_count into v_global_count;
  insert into public.public_request_windows (bucket_key, window_start, request_count)
  values ('ip:' || p_ip_key, v_window, 1)
  on conflict (bucket_key, window_start) do update set request_count = public.public_request_windows.request_count + 1
  returning request_count into v_ip_count;
  return query select
    v_global_count <= p_global_limit and v_ip_count <= p_ip_limit,
    greatest(1, pg_catalog.ceil(extract(epoch from (v_window + pg_catalog.make_interval(secs => p_window_seconds) - p_now)))::integer);
end;
$$;

create or replace function public.acquire_public_fetch(
  p_url_hash text,
  p_lease_id uuid,
  p_now timestamptz,
  p_max_concurrent integer,
  p_lease_seconds integer
)
returns table (allowed boolean, reason text, lease_id uuid, cached_payload jsonb)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb;
  v_active integer;
begin
  if p_url_hash = '' or p_max_concurrent < 1 or p_lease_seconds < 1 then
    raise exception 'invalid public fetch parameters';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('public-fetch-concurrency'));
  select payload into v_payload from public.public_fetch_cache
  where url_hash = p_url_hash and expires_at > p_now;
  if found then
    return query select true, null::text, null::uuid, v_payload;
    return;
  end if;
  delete from public.public_fetch_cache where expires_at <= p_now;
  delete from public.public_fetch_leases where expires_at <= p_now;
  select count(*)::integer into v_active from public.public_fetch_leases;
  if v_active >= p_max_concurrent then
    return query select false, 'concurrency_limit'::text, null::uuid, null::jsonb;
    return;
  end if;
  insert into public.public_fetch_leases (lease_id, expires_at)
  values (p_lease_id, p_now + pg_catalog.make_interval(secs => p_lease_seconds));
  return query select true, null::text, p_lease_id, null::jsonb;
end;
$$;

create or replace function public.finish_public_fetch(
  p_lease_id uuid,
  p_url_hash text,
  p_payload jsonb,
  p_now timestamptz,
  p_cache_seconds integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.public_fetch_leases where lease_id = p_lease_id;
  if p_payload is not null and p_url_hash <> '' and p_cache_seconds > 0 then
    insert into public.public_fetch_cache (url_hash, payload, expires_at)
    values (p_url_hash, p_payload, p_now + pg_catalog.make_interval(secs => p_cache_seconds))
    on conflict (url_hash) do update set payload = excluded.payload, expires_at = excluded.expires_at;
  end if;
end;
$$;

create or replace function public.run_data_retention()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_snapshots integer;
  v_experiments integer;
  v_windows integer;
  v_leases integer;
  v_cache integer;
begin
  delete from public.page_snapshots where captured_at < now() - interval '30 days';
  get diagnostics v_snapshots = row_count;
  delete from public.experiment_events where created_at < now() - interval '180 days';
  get diagnostics v_experiments = row_count;
  delete from public.public_request_windows where window_start < now() - interval '2 days';
  get diagnostics v_windows = row_count;
  delete from public.public_fetch_leases where expires_at <= now();
  get diagnostics v_leases = row_count;
  delete from public.public_fetch_cache where expires_at <= now();
  get diagnostics v_cache = row_count;
  return pg_catalog.jsonb_build_object('page_snapshots', v_snapshots, 'experiment_events', v_experiments,
    'rate_limit_windows', v_windows, 'fetch_leases', v_leases, 'fetch_cache', v_cache);
end;
$$;

revoke all on function public.rate_limit_public_request(text,timestamptz,integer,integer,integer) from public, anon, authenticated;
revoke all on function public.acquire_public_fetch(text,uuid,timestamptz,integer,integer) from public, anon, authenticated;
revoke all on function public.finish_public_fetch(uuid,text,jsonb,timestamptz,integer) from public, anon, authenticated;
revoke all on function public.run_data_retention() from public, anon, authenticated;
grant execute on function public.rate_limit_public_request(text,timestamptz,integer,integer,integer) to service_role;
grant execute on function public.acquire_public_fetch(text,uuid,timestamptz,integer,integer) to service_role;
grant execute on function public.finish_public_fetch(uuid,text,jsonb,timestamptz,integer) to service_role;
grant execute on function public.run_data_retention() to service_role;
