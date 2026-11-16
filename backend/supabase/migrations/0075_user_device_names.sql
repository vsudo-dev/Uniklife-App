-- ============================================================================
--  0075_user_device_names.sql — rich device names for the session list
--
--  auth.sessions.user_agent is useless for native apps (it arrives as
--  "okhttp"/"CFNetwork"/"node"), so — like Instagram / X — we capture real
--  device metadata on the client at sign-in (model, OS + version, app version)
--  and store it keyed to the session. list_my_sessions() then LEFT JOINs it so
--  each device shows as e.g. "iPhone 15 Pro · iOS 17.5" or "Chrome · Windows".
--
--  register_my_device() derives session_id + user_id from the caller's JWT, so
--  a user can only ever write their own device row. Rows are cleaned up when the
--  matching session is revoked.
-- ============================================================================

create table if not exists public.user_devices (
  session_id  uuid primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  platform    text,               -- 'ios' | 'android' | 'web'
  device_name text,               -- "iPhone 15 Pro", "Samsung SM-G991B", "Windows PC"
  os_name     text,               -- "iOS", "Android", "Windows", "macOS"
  os_version  text,               -- "17.5", "14", "11"
  client      text,               -- "Uniklife app" | "Chrome" | "Safari"
  app_version text,
  last_seen   timestamptz not null default now(),
  created_at  timestamptz not null default now()
);

create index if not exists user_devices_user_idx on public.user_devices (user_id);

alter table public.user_devices enable row level security;

-- Read own rows (writes go through the SECURITY DEFINER RPC only).
drop policy if exists p_user_devices_own_read on public.user_devices;
create policy p_user_devices_own_read on public.user_devices
  for select to authenticated
  using (user_id = auth.uid());

grant select on public.user_devices to authenticated;

-- --- register / refresh this device ------------------------------------------
create or replace function public.register_my_device(
  p_platform    text,
  p_device_name text,
  p_os_name     text,
  p_os_version  text,
  p_client      text,
  p_app_version text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_sid uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
begin
  if v_uid is null or v_sid is null then
    return;  -- no session → nothing to record
  end if;
  insert into public.user_devices as d
    (session_id, user_id, platform, device_name, os_name, os_version, client, app_version, last_seen)
  values
    (v_sid, v_uid, p_platform, p_device_name, p_os_name, p_os_version, p_client, p_app_version, now())
  on conflict (session_id) do update set
    platform    = excluded.platform,
    device_name = excluded.device_name,
    os_name     = excluded.os_name,
    os_version  = excluded.os_version,
    client      = excluded.client,
    app_version = excluded.app_version,
    last_seen   = now();
end;
$$;

revoke all on function public.register_my_device(text, text, text, text, text, text) from public, anon;
grant execute on function public.register_my_device(text, text, text, text, text, text) to authenticated;

-- --- list my sessions (now enriched with device metadata) --------------------
-- Return type changed vs 0074 → must drop before recreate.
drop function if exists public.list_my_sessions();
create or replace function public.list_my_sessions()
returns table (
  session_id  uuid,
  user_agent  text,
  ip          text,
  created_at  timestamptz,
  last_seen   timestamptz,
  not_after   timestamptz,
  is_current  boolean,
  platform    text,
  device_name text,
  os_name     text,
  os_version  text,
  client      text,
  app_version text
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
    coalesce(d.last_seen, s.updated_at),
    s.not_after,
    (s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid),
    d.platform,
    d.device_name,
    d.os_name,
    d.os_version,
    d.client,
    d.app_version
  from auth.sessions s
  left join public.user_devices d on d.session_id = s.id
  where s.user_id = auth.uid()
  order by
    (s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid) desc,
    coalesce(d.last_seen, s.updated_at) desc nulls last;
$$;

-- --- keep device rows in sync when sessions are revoked -----------------------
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
  if p_session_id = v_current then
    raise exception 'Use sign out to end the current session';
  end if;
  delete from public.user_devices where session_id = p_session_id and user_id = v_uid;
  delete from auth.sessions where id = p_session_id and user_id = v_uid;
  return found;
end;
$$;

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
  delete from public.user_devices
   where user_id = v_uid and (v_current is null or session_id <> v_current);
  delete from auth.sessions
   where user_id = v_uid and (v_current is null or id <> v_current);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
