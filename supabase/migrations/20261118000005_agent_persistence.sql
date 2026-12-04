-- Agent resume state and idempotent change log details.
alter type public.change_status add value if not exists 'pending';

alter table public.agent_runs
  add column if not exists usage jsonb not null default '{"changes":0,"pagesFetched":0,"llmTokens":0,"dataSpendMicro":0}'::jsonb,
  add column if not exists limits jsonb not null default '{"maxChanges":0,"maxPagesFetched":0,"maxLlmTokens":0,"maxDataSpendMicro":0}'::jsonb;

alter table public.site_changes
  add column if not exists target_platform text not null default 'unknown',
  add column if not exists target_kind text not null default 'page',
  add column if not exists target_id text not null default 'unknown',
  add column if not exists target_url text not null default '',
  add column if not exists field text not null default 'unknown',
  add column if not exists before_value jsonb,
  add column if not exists after_value jsonb,
  add column if not exists idempotency_key text;

create unique index if not exists site_changes_idempotency_key_idx
  on public.site_changes (org_id, idempotency_key)
  where idempotency_key is not null;
