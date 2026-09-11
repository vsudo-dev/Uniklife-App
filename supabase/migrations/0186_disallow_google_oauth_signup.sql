-- ============================================================================
--  0186_disallow_google_oauth_signup.sql
--  Disallows direct sign-up with Google OAuth.
--  Only pre-existing account holders who have already registered on Uniklife
--  may sign in with Google.
-- ============================================================================

/**
 * Guard on auth.users:
 * Blocks new user creation originating from Google OAuth.
 * Existing accounts signing in with Google are linked by email or identity
 * update and do not perform an INSERT into auth.users.
 */
create or replace function public.check_oauth_signup_allowed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Check if user is being inserted as a fresh OAuth account (Google)
  if (new.raw_app_meta_data->>'provider' = 'google') or
     (new.raw_app_meta_data->'providers' @> '["google"]'::jsonb and coalesce(new.encrypted_password, '') = '') then
    raise exception 'Google sign-up is disabled. Only existing account holders may sign in with Google. Please register first.';
  end if;
  return new;
exception when others then
  -- Propagate exception to stop insertion
  raise;
end;
$$;

do $$
begin
  drop trigger if exists tr_check_oauth_signup_allowed on auth.users;
  create trigger tr_check_oauth_signup_allowed
    before insert on auth.users
    for each row execute function public.check_oauth_signup_allowed();
exception when others then
  raise notice 'auth.users OAuth guard trigger skipped: %', sqlerrm;
end $$;

/**
 * Validates whether an authenticated user is a legitimate pre-existing member.
 * If a new OAuth user slipped through (e.g. if the before-insert trigger was bypassed),
 * this function purges the orphaned user from auth.users and profiles, returning false.
 */
create or replace function public.verify_and_guard_google_session()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_provider text;
  v_providers jsonb;
  v_created_at timestamptz;
  v_has_password boolean;
  v_terms text;
  v_profile_exists boolean;
begin
  v_uid := auth.uid();
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'No active session');
  end if;

  select
    u.raw_app_meta_data->>'provider',
    coalesce(u.raw_app_meta_data->'providers', '[]'::jsonb),
    u.created_at,
    (coalesce(u.encrypted_password, '') <> ''),
    u.raw_user_meta_data->>'terms_accepted_at'
  into
    v_provider,
    v_providers,
    v_created_at,
    v_has_password,
    v_terms
  from auth.users u
  where u.id = v_uid;

  -- If this is an OAuth-only user created in the last 2 minutes without password or terms acceptance
  if (v_provider = 'google' or v_providers = '["google"]'::jsonb)
     and not v_has_password
     and v_terms is null
     and v_created_at > (now() - interval '2 minutes') then
    
    -- Purge unapproved user
    delete from public.profiles where id = v_uid;
    delete from auth.users where id = v_uid;

    return jsonb_build_object(
      'ok', false,
      'error', 'No existing account found with this Google email. Please sign up first.'
    );
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.verify_and_guard_google_session() from public;
grant execute on function public.verify_and_guard_google_session() to authenticated;

comment on function public.verify_and_guard_google_session() is
  'Verifies if current session belongs to a legitimate registered member; purges direct OAuth signups.';
