create unique index if not exists agent_runs_site_idempotency_unique
  on public.agent_runs (org_id, site_id, (payload ->> 'idempotencyKey'))
  where payload ? 'idempotencyKey';

alter table public.approvals
  add column if not exists waitpoint_token_id text;

create unique index if not exists approvals_org_change_unique
  on public.approvals (org_id, change_id)
  where change_id is not null;
