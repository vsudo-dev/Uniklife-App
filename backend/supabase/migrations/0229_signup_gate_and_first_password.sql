-- ============================================================================
--  0229 — close public signup, let staff add members, force a password once
--
--  WHAT THIS CHANGES
--
--  Three connected things, all switchable from one setting:
--
--   1. `platform_auth_config.public_signup_enabled` — the switch. Off means
--      nobody registers themselves; members exist because an admin added
--      them. Default TRUE so applying this migration changes nothing until
--      somebody deliberately turns it off.
--
--   2. `profiles.must_set_password` — an admin-created member signs in with
--      an emailed code and has no password at all. On first sign-in they are
--      made to choose one, so there is a credential that belongs to them and
--      not to whoever can read the invite mail.
--
--   3. The Google trigger learns about the switch. It exists already
--      (`check_oauth_signup_allowed`) but refuses EVERY new Google account
--      unconditionally, with no way to allow one — so the flag it should have
--      been reading did not exist. It now allows Google sign-up when public
--      signup is on, and always allows a member an admin created.
--
--  WHY THE GOOGLE PATH NEEDS ITS OWN GUARD
--
--  Turning signup off in our own code is not enough. Supabase creates the
--  `auth.users` row for an OAuth sign-in before any of our code runs, so a
--  stranger tapping "Continue with Google" would get an account no matter
--  what the login screen showed. The check has to sit on the insert itself,
--  which is what the trigger does.
--
--  HOW AN ADMIN-CREATED MEMBER IS RECOGNISED
--
--  By a marker the creator sets: `raw_user_meta_data.created_by_admin`.
--  `auth.admin.createUser` runs as service_role, and so does a self-serve OTP
--  signup, so the ROLE cannot tell them apart — only an explicit marker can.
--  It is set by the admin "Add member" path and by nothing else.
--
--  DELIBERATELY NOT DONE HERE
--
--  This does not touch Supabase's own project-level `disable_signup`. That
--  would also block `auth.admin.createUser`, which is precisely the path
--  staff need once public signup is closed.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
--  1. The switch.
-- ---------------------------------------------------------------------------

alter table public.platform_auth_config
  add column if not exists public_signup_enabled boolean not null default true;

comment on column public.platform_auth_config.public_signup_enabled is
  'When false, nobody may register themselves — email-OTP signup is refused by the auth-otp function and a new Google account is refused by check_oauth_signup_allowed. Staff can still add members, which is the point. Default true so nothing changes until it is deliberately turned off. See migration 0229.';

-- ---------------------------------------------------------------------------
--  2. First-sign-in password.
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists must_set_password boolean not null default false;

comment on column public.profiles.must_set_password is
  'Set when an admin creates the member, cleared once they choose a password. An admin-created member arrives with no password at all, so until this is cleared their only credential is whoever can read the invite mail. The apps block on a set-password screen while it is true. See migration 0229.';

-- Read by the login screens before a session exists, so it has to be callable
-- by anon. It exposes one boolean about the platform and nothing about any
-- person, which is why that is acceptable here.
create or replace function public.signup_open()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select public_signup_enabled from public.platform_auth_config where scope = 'global' limit 1),
    true
  );
$$;

revoke all on function public.signup_open() from public;
grant execute on function public.signup_open() to anon, authenticated, service_role;

comment on function public.signup_open is
  'Whether self-serve registration is open. Deliberately callable by anon: the signup screen must know before anyone has a session. Returns one platform-level boolean and nothing about any member.';

-- ---------------------------------------------------------------------------
--  3. Teach the Google guard about the switch.
--
--  The previous version refused every new Google account unconditionally and
--  had no way to permit one. Three outcomes now:
--
--    admin-created  -> allowed, whatever the switch says
--    signup open    -> allowed
--    signup closed  -> refused, with a message that tells the person what to
--                      do rather than just that they failed
--
--  It stays SECURITY DEFINER on auth.users, and still only ever inspects the
--  row being inserted.
-- ---------------------------------------------------------------------------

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
  is_google :=
    (new.raw_app_meta_data->>'provider' = 'google')
    or (
      new.raw_app_meta_data->'providers' @> '["google"]'::jsonb
      and coalesce(new.encrypted_password, '') = ''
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

-- ---------------------------------------------------------------------------
--  4. Clearing the flag.
--
--  A SECURITY DEFINER function rather than an RLS grant: the member is allowed
--  to clear their OWN flag and only by actually setting a password, and
--  `profiles` RLS would let them clear it by writing the column directly.
-- ---------------------------------------------------------------------------

create or replace function public.mark_password_set()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  update public.profiles
     set must_set_password = false,
         updated_at = now()
   where id = auth.uid();
end;
$$;

revoke all on function public.mark_password_set() from public, anon;
grant execute on function public.mark_password_set() to authenticated;

comment on function public.mark_password_set is
  'Clears the caller''s own must_set_password flag after they have set one. Definer rather than a column grant so the flag can only be cleared for oneself. See migration 0229.';

commit;
