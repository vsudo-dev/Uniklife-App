-- ============================================================================
--  0074_user_sessions.sql — self-service device / session management
--
--  Lets a signed-in user (a) list their own active sessions across devices,
--  (b) revoke a single other device, (c) revoke every other device.
--
--  Supabase's client SDK cannot read auth.sessions (it is not exposed to
--  anon/authenticated). These SECURITY DEFINER functions run as the owner
--  (postgres, which has access to the auth schema) but every function is
--  hard-scoped to auth.uid(), so a user can only ever see or revoke their own
--  sessions. search_path is emptied and all objects are schema-qualified per
--  Supabase's SECURITY DEFINER hardening guidance.
--
--  "Current" device is detected from the caller's JWT session_id claim.
--  Deleting an auth.sessions row cascades to its refresh tokens, so the target
--  device is signed out on its next token refresh (≤ jwt_exp, default 1h).
--
--  Pairs with the client change from global- to local-scope sign-out, so that
--  logging out on one device no longer ends every other device's session.
-- ============================================================================

-- --- list my sessions --------------------------------------------------------
create or replace function public.list_my_sessions()
returns table (
  session_id uuid,
  user_agent text,
  ip         text,
  created_at timestamptz,
  last_seen  timestamptz,
  not_after  timestamptz,
  is_current boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    s.id,
    s.user_agent,
    host(s.ip),
    s.created_at,
    s.updated_at,
    s.not_after,
    (s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid)
  from auth.sessions s
  where s.user_id = auth.uid()
  order by
    (s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid) desc,
    s.updated_at desc nulls last;
$$;

-- --- revoke one specific (other) device --------------------------------------
create or replace function public.revoke_my_session(p_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_current uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  -- The caller ends their own device with a normal client sign-out, not here.
  if p_session_id = v_current then
    raise exception 'Use sign out to end the current session';
  end if;
  delete from auth.sessions
   where id = p_session_id
     and user_id = v_uid;
  return found;
end;
$$;

-- --- revoke every other device ------------------------------------------------
create or replace function public.revoke_my_other_sessions()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_current uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  v_count   integer;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  delete from auth.sessions
   where user_id = v_uid
     and (v_current is null or id <> v_current);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- --- grants: authenticated only ----------------------------------------------
revoke all on function public.list_my_sessions()          from public, anon;
revoke all on function public.revoke_my_session(uuid)      from public, anon;
revoke all on function public.revoke_my_other_sessions()   from public, anon;

grant execute on function public.list_my_sessions()        to authenticated;
grant execute on function public.revoke_my_session(uuid)    to authenticated;
grant execute on function public.revoke_my_other_sessions() to authenticated;
