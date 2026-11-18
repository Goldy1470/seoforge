-- Vault secrets are read only through a server-only RPC called by the service role.
-- The function has a fixed, empty search_path and returns only the requested secret.
create or replace function public.read_site_connection_secret(p_secret_id text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select ds.decrypted_secret
  from vault.decrypted_secrets as ds
  where ds.id::text = p_secret_id
  limit 1;
$$;

revoke all on function public.read_site_connection_secret(text) from public;
revoke all on function public.read_site_connection_secret(text) from anon, authenticated;
grant execute on function public.read_site_connection_secret(text) to service_role;
