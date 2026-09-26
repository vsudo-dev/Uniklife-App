-- ============================================================================
--  0231 — the signup gate must not refuse an insert it cannot classify
--
--  `check_oauth_signup_allowed` decides whether a row is a Google signup:
--
--      is_google := (new.raw_app_meta_data->>'provider' = 'google')
--                   or (new.raw_app_meta_data->'providers' @> '["google"]' and …);
--
--  When `raw_app_meta_data` carries no provider at all, both sides are NULL, so
--  `is_google` is NULL rather than false. `if not is_google then return new` is
--  then `if NULL`, which does not branch — so the row falls past the early
--  return and into the closed-signup refusal, and an insert that is not a
--  Google signup at all is rejected with "This platform is invitation only".
--
--  Found by an insert made directly against `auth.users` while testing the
--  bulk importer: it was refused as a Google signup despite naming no provider.
--  GoTrue itself always stamps `{"provider":"email",…}`, so `auth.admin.createUser`
--  — the path the importer and the admin "Add member" button use — is not
--  affected today. The gate should still fail open for a row it cannot classify
--  rather than refusing it: it exists to stop strangers registering themselves
--  through Google, and a row with no provider is not that.
-- ============================================================================

begin;

create or replace function public.check_oauth_signup_allowed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_google boolean;
  by_admin  boolean;
  is_open   boolean;
begin
  -- coalesce, so an insert carrying no provider metadata reads as "not Google"
  -- instead of NULL. Without it the IF below does not branch and the row is
  -- refused. See migration 0231.
  is_google := coalesce(
    (new.raw_app_meta_data->>'provider' = 'google')
    or (
      new.raw_app_meta_data->'providers' @> '["google"]'::jsonb
      and coalesce(new.encrypted_password, '') = ''
    ),
    false
  );

  if not is_google then
    return new;
  end if;

  -- An admin adding a member is never a public signup, whatever the switch says.
  by_admin := coalesce(new.raw_user_meta_data->>'created_by_admin', '') = 'true';
  if by_admin then
    return new;
  end if;

  is_open := coalesce(
    (select public_signup_enabled from public.platform_auth_config where scope = 'global' limit 1),
    true
  );

  if is_open then
    return new;
  end if;

  raise exception
    'This platform is invitation only. Ask your Uniklife contact to add you, then sign in with Google using that same address.'
    using errcode = '42501';
end;
$$;

commit;
