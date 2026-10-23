-- =============================================================================
--  0285 — Security hardening: member contact details, verification evidence,
--         login-throttle reset, maintenance RPCs open to anon.
--
--  Idempotent; no begin/commit (the runner wraps it). No function changes its
--  signature or return type (42P13 trap).
--
--  1. profiles.email / profiles.phone were readable by ANYONE.
--     profiles has `p_profiles_read ... using (true)` since 0002 and anon holds
--     the Supabase default table grants, so with only the public publishable key
--       GET /rest/v1/profiles?select=name,email,phone&limit=1000
--     returned every member's email and phone, unauthenticated, page after page.
--     The web/mobile profile pages also fetched `select *` for every viewer and
--     merely *hid* the contact block behind "Connect to view".
--
--     Fix (this migration): anon keeps column-level SELECT on every profiles
--     column EXCEPT email and phone. Signed-in members get contact details of
--     someone else only through profile_contact() below, which applies the
--     owner's own show_email / show_phone switches (0041) — switches that were
--     never enforced before.
--
--     NOT YET DONE (phase 2, deliberately left commented at the bottom): the
--     same column restriction for `authenticated`. Any signed-in member can still
--     read every email/phone straight off the table. ~15 admin screens and the
--     own-profile hydration read email/phone through the table and must move to
--     profile_contact()/an admin RPC first, or they break.
--
--  2. verifications.evidence (GSTIN, PAN, provider status) was `using (true)`
--     for everyone. No client reads this table; only verify-gst writes it with
--     the service role. Now: owner of the subject, or platform staff.
--
--  3. login_throttle_record(identifier, true) let anyone wipe the failure
--     counter of ANY account — a password-guessing script resets its own
--     lockout after every attempt. A success now only clears the row when the
--     caller is signed in as that very identifier (the client records success
--     right after signInWithPassword, so it holds that session).
--
--  4. purge_old_notifications() / login_throttle_sweep() were only revoked
--     "from public", which leaves Supabase's separate anon/authenticated grants
--     in place. Both are cron/service-only.
-- =============================================================================


-- ---------------------------------------------------------------------------
-- 1a. profiles: anon loses email + phone (column grants built from the live
--     column list so a column added later is not silently missed or mistyped).
-- ---------------------------------------------------------------------------
do $$
declare
  v_cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position)
    into v_cols
    from information_schema.columns
   where table_schema = 'public'
     and table_name   = 'profiles'
     and column_name not in ('email', 'phone');

  execute 'revoke select on public.profiles from anon';
  execute format('grant select (%s) on public.profiles to anon', v_cols);
end $$;


-- ---------------------------------------------------------------------------
-- 1b. profile_contact(): the one sanctioned way to read someone's contact
--     details. Returns zero rows when the caller may see nothing.
--       · yourself                      → both
--       · platform staff                → both
--       · a connected member            → email if show_email, phone if show_phone
--       · anyone else / signed out      → nothing
-- ---------------------------------------------------------------------------
create or replace function public.profile_contact(p_user_id uuid)
returns table (email text, phone text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me          uuid := auth.uid();
  v_full      boolean := false;
  v_connected boolean := false;
  v_show_e    boolean := false;
  v_show_p    boolean := false;
begin
  if me is null or p_user_id is null then
    return;
  end if;

  if p_user_id = me or coalesce(public.is_platform_staff(me), false) then
    v_full := true;
  else
    select exists (
      select 1 from public.connections c
       where c.state = 'connected'
         and ((c.requester_id = me and c.addressee_id = p_user_id)
           or (c.addressee_id = me and c.requester_id = p_user_id))
    ) into v_connected;

    if not v_connected then
      return;
    end if;

    select coalesce(s.show_email, false), coalesce(s.show_phone, false)
      into v_show_e, v_show_p
      from public.user_settings s
     where s.user_id = p_user_id;
  end if;

  return query
    select case when v_full or coalesce(v_show_e, false)
                then nullif(btrim(coalesce(p.email, '')), '') end,
           case when v_full or coalesce(v_show_p, false)
                then nullif(btrim(coalesce(p.phone, '')), '') end
      from public.profiles p
     where p.id = p_user_id;
end;
$$;

revoke all on function public.profile_contact(uuid) from public, anon, authenticated;
grant execute on function public.profile_contact(uuid) to authenticated, service_role;

comment on function public.profile_contact(uuid) is
  'Contact details of one member for the caller: self/staff see both; a connected member sees what the owner switched on (user_settings.show_email/show_phone); everyone else nothing. Replaces reading profiles.email/phone directly. See 0285.';


-- ---------------------------------------------------------------------------
-- 2. verifications: evidence is no longer world-readable.
-- ---------------------------------------------------------------------------
drop policy if exists p_verif_read on public.verifications;
create policy p_verif_read on public.verifications for select
  to authenticated
  using (
    (subject_type = 'profile' and subject_id = (select auth.uid()))
    or (subject_type = 'business' and exists (
          select 1 from public.businesses b
           where b.id = verifications.subject_id
             and b.owner_id = (select auth.uid())))
    or (select public.is_platform_staff())
  );

revoke all on public.verifications from anon;


-- ---------------------------------------------------------------------------
-- 3. login_throttle_record: a success only clears the caller's own row.
--    Same signature and return type as 0110.
-- ---------------------------------------------------------------------------
create or replace function public.login_throttle_record(
  p_identifier text,
  p_success    boolean
)
returns table (locked boolean, retry_after integer, attempts_left integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id     text := lower(btrim(coalesce(p_identifier, '')));
  r        public.auth_login_throttle%rowtype;
  v_max    integer  := public.login_throttle_max_attempts();
  v_locked timestamptz;
  v_claims jsonb := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
  v_self   boolean;
begin
  if v_id = '' then
    return query select false, 0, v_max;
    return;
  end if;

  if p_success then
    -- Only the account that actually signed in may clear its own history.
    -- service_role (no end-user claims) keeps the old behaviour.
    v_self := auth.uid() is not null and (
                 lower(coalesce(v_claims->>'email', '')) = v_id
              or regexp_replace(coalesce(v_claims->>'phone', ''), '\D', '', 'g')
                   = regexp_replace(v_id, '\D', '', 'g') and coalesce(v_claims->>'phone', '') <> '');
    if v_self or coalesce(v_claims->>'role', '') = 'service_role' then
      delete from public.auth_login_throttle where identifier = v_id;
    end if;
    return query select false, 0, v_max;
    return;
  end if;

  select * into r from public.auth_login_throttle where identifier = v_id;
  if found and r.locked_until is not null and r.locked_until > now() then
    return query
      select true,
             ceil(extract(epoch from (r.locked_until - now())))::integer,
             0;
    return;
  end if;

  insert into public.auth_login_throttle as t (
    identifier, failed_count, first_failed_at, last_failed_at, updated_at
  )
  values (v_id, 1, now(), now(), now())
  on conflict (identifier) do update
    set failed_count =
          case
            when t.last_failed_at < now() - public.login_throttle_window() then 1
            else t.failed_count + 1
          end,
        first_failed_at =
          case
            when t.last_failed_at < now() - public.login_throttle_window() then now()
            else coalesce(t.first_failed_at, now())
          end,
        last_failed_at = now(),
        updated_at     = now()
  returning * into r;

  if r.failed_count >= v_max then
    v_locked := now() + public.login_throttle_duration(r.lockout_count);
    update public.auth_login_throttle
       set locked_until   = v_locked,
           lockout_count  = lockout_count + 1,
           failed_count   = 0,
           first_failed_at = null,
           updated_at     = now()
     where identifier = v_id;

    return query
      select true,
             ceil(extract(epoch from (v_locked - now())))::integer,
             0;
    return;
  end if;

  return query select false, 0, greatest(v_max - r.failed_count, 0);
end;
$$;


-- ---------------------------------------------------------------------------
-- 4. Maintenance RPCs: name the roles (revoke-from-public is not enough).
-- ---------------------------------------------------------------------------
revoke all on function public.purge_old_notifications() from public, anon, authenticated;
grant execute on function public.purge_old_notifications() to service_role;

revoke all on function public.login_throttle_sweep() from public, anon, authenticated;
grant execute on function public.login_throttle_sweep() to service_role;


-- ---------------------------------------------------------------------------
-- PHASE 2 — NOT APPLIED. Uncomment only after every authenticated reader of
-- profiles.email/phone (admin screens, own-profile hydration in
-- frontend/src/lib/supabase/live.ts, store.ts updateUserProfile .select(...),
-- mobile fetchMyProfile select('*')) reads through profile_contact() or an
-- admin RPC. Otherwise those requests fail with 42501.
-- ---------------------------------------------------------------------------
-- do $$
-- declare v_cols text;
-- begin
--   select string_agg(quote_ident(column_name), ', ' order by ordinal_position)
--     into v_cols from information_schema.columns
--    where table_schema = 'public' and table_name = 'profiles'
--      and column_name not in ('email', 'phone');
--   execute 'revoke select on public.profiles from authenticated';
--   execute format('grant select (%s) on public.profiles to authenticated', v_cols);
-- end $$;
