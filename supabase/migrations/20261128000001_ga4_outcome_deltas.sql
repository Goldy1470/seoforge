alter table public.outcomes
  add column if not exists ga4_before_values jsonb,
  add column if not exists ga4_after_values jsonb,
  add column if not exists ga4_event_names text[];
