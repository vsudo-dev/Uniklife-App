-- ============================================================================
--  0225 — read one partner credential out of Vault, by name
--
--  `sync_connections` stores the NAME of a secret, never the secret. The sync
--  function needs a way to turn that name into a value at call time, and
--  `vault.decrypted_secrets` is not reachable from an edge function's
--  PostgREST role directly.
--
--  Deliberately narrow: it takes a name and returns one value, and it is
--  granted to nothing. Only service_role reaches it, which is the role the
--  edge function already runs as — and service_role bypassing RLS is exactly
--  why this must not be granted any wider. A function that returns arbitrary
--  Vault secrets to `authenticated` would be a credential oracle.
--
--  0078 already reads Vault this way for the dispatcher's cron secret; this
--  is the same pattern with the name passed in rather than hardcoded.
-- ============================================================================

begin;

create or replace function public.sync_read_secret(p_name text)
returns text
language plpgsql
stable
security definer
set search_path = public, vault
as $$
declare
  v text;
begin
  if p_name is null or p_name = '' then
    return null;
  end if;
  select decrypted_secret into v
  from vault.decrypted_secrets
  where name = p_name
  limit 1;
  return v;
end;
$$;

-- Lock it down. "revoke from public" alone does NOT stop anon/authenticated on
-- a Supabase RPC — they are granted separately and must be revoked by name.
revoke all on function public.sync_read_secret(text) from public;
revoke all on function public.sync_read_secret(text) from anon;
revoke all on function public.sync_read_secret(text) from authenticated;
grant execute on function public.sync_read_secret(text) to service_role;

comment on function public.sync_read_secret is
  'Resolves one Vault secret by name for the user-sync edge function. service_role only — granting this to authenticated would turn it into a credential oracle. See migration 0225.';

commit;
