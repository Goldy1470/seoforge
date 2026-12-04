alter type public.change_status add value if not exists 'preview';

alter table public.site_changes
  add column if not exists platform_change_id text;
