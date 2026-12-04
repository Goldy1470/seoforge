-- One subscription row per Clerk org (webhook upsert target)
create unique index if not exists subscriptions_org_id_uidx on public.subscriptions (org_id);
