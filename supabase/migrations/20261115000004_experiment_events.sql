-- A/B test events from the marketing site (anonymous visitors).
create table if not exists public.experiment_events (
  id bigint generated always as identity primary key,
  experiment text not null,
  variant text not null,
  event text not null,
  visitor_id text not null,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists experiment_events_lookup
  on public.experiment_events (experiment, variant, event);

-- Written only by the server (service role). No policies: no client access.
alter table public.experiment_events enable row level security;

-- One row per variant: unique visitors who saw it, and who clicked sign-up.
create or replace view public.experiment_results
with (security_invoker = true) as
select
  experiment,
  variant,
  count(distinct visitor_id) filter (where event = 'exposure') as visitors,
  count(distinct visitor_id) filter (where event = 'signup_click') as signup_clicks,
  count(distinct visitor_id) filter (where event = 'bundle_click') as bundle_clicks,
  round(
    100.0 * count(distinct visitor_id) filter (where event = 'signup_click')
    / nullif(count(distinct visitor_id) filter (where event = 'exposure'), 0), 1
  ) as signup_click_rate_pct
from public.experiment_events
group by experiment, variant;
