alter table public.outcomes
  add column if not exists before_start date,
  add column if not exists before_end date,
  add column if not exists after_start date,
  add column if not exists after_end date,
  add column if not exists due_at timestamptz;

create unique index if not exists outcomes_org_change_metric_unique
  on public.outcomes (org_id, change_id, metric)
  where change_id is not null;
