-- ============================================================================
--  0259_access_limits.sql — Netflix/Hotstar-style device + concurrent stream limits
--
--  Config: system_settings key 'access_limits' (staff-only; covered for read AND
--  write by 0219's p_system_settings_staff_write, which is `for all` on
--  settings.configure — no public read policy is added, so members cannot read
--  it; they get their own resolved numbers via my_access_limits()).
--
--  Why a new table and not user_devices (0075): user_devices is keyed by
--  auth session_id (one row per sign-in), so a device that signs in twice counts
--  twice and a sign-out loses its identity. Limits need a STABLE per-install /
--  per-browser device_id, so access_devices is keyed (user_id, device_id) and
--  merely *binds* the current session_id. user_devices / register_my_device /
--  list_my_sessions / revoke_my_session are left untouched; device_sign_out
--  also deletes the matching user_devices row, exactly as revoke_my_session does.
--
--  ENFORCEMENT
--   * Device limit / device sign-out is REAL: the evicted/signed-out device's
--     auth.sessions row is deleted (cascades to auth.refresh_tokens), so its next
--     token refresh fails and it is signed out within jwt_exp (<= 1h), same
--     mechanism as revoke_my_session (0074/0075). Its access token stays valid
--     until expiry.
--   * Stream limits are COOPERATIVE: stream_leases are advisory records the apps
--     must respect (start before play, heartbeat, stop on 'ended'). Content RLS
--     (courses/lessons/video URLs) is NOT tied to leases, so a modified client
--     can still fetch media. Tie signed media URLs to a live lease if hard
--     enforcement is ever required.
-- ============================================================================

/* ---- 1. seed config ------------------------------------------------------ */
insert into public.system_settings (key, value)
values ('access_limits', jsonb_build_object(
  'enabled', true,
  'staffExempt', true,
  'onDeviceLimit', 'block',
  'streamReleaseMinutes', 5,
  'defaults', jsonb_build_object('maxDevices', 5, 'maxStreams', 2),
  'levels', jsonb_build_object(
    'boss',  jsonb_build_object('maxDevices', null, 'maxStreams', null),
    'ubm',   jsonb_build_object('maxDevices', null, 'maxStreams', null),
    'msgb',  jsonb_build_object('maxDevices', null, 'maxStreams', null),
    'sip',   jsonb_build_object('maxDevices', null, 'maxStreams', null),
    'vkm',   jsonb_build_object('maxDevices', null, 'maxStreams', null))
))
on conflict (key) do nothing;

/* ---- 2. tables ------------------------------------------------------------ */
create table if not exists public.access_devices (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  device_id    text not null check (length(device_id) between 8 and 128),
  platform     text,
  name         text,
  session_id   uuid,
  last_seen_at timestamptz not null default now(),
  revoked_at   timestamptz,
  created_at   timestamptz not null default now(),
  unique (user_id, device_id)
);
create index if not exists access_devices_user_active_idx
  on public.access_devices (user_id, last_seen_at) where revoked_at is null;

create table if not exists public.stream_leases (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  device_id    text not null,
  lesson_id    uuid,
  started_at   timestamptz not null default now(),
  heartbeat_at timestamptz not null default now(),
  ended_at     timestamptz,
  ended_reason text   -- stopped | taken_over | expired | device_signed_out | device_evicted
);
create index if not exists stream_leases_user_active_idx
  on public.stream_leases (user_id) where ended_at is null;

alter table public.access_devices enable row level security;
alter table public.stream_leases  enable row level security;

-- Supabase default privileges grant ALL to anon/authenticated on new tables:
-- strip them, then give back SELECT only. Writes go through the RPCs.
revoke all on public.access_devices from public, anon, authenticated;
revoke all on public.stream_leases  from public, anon, authenticated;
grant select on public.access_devices to authenticated;
grant select on public.stream_leases  to authenticated;

drop policy if exists p_access_devices_own_read on public.access_devices;
create policy p_access_devices_own_read on public.access_devices
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists p_stream_leases_own_read on public.stream_leases;
create policy p_stream_leases_own_read on public.stream_leases
  for select to authenticated using (user_id = (select auth.uid()));

/* ---- 3. internal resolver (not granted to clients) ----------------------- */
create or replace function public._access_limits_for(p_user uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_cfg   jsonb;
  v_lvl   jsonb;
  v_on    boolean;
  v_exempt boolean := false;
begin
  select value into v_cfg from public.system_settings where key = 'access_limits';
  v_cfg := coalesce(v_cfg, '{}'::jsonb);
  v_on  := coalesce((v_cfg->>'enabled')::boolean, false);
  v_lvl := coalesce(v_cfg->'levels'->public.member_level(p_user), '{}'::jsonb);
  if coalesce((v_cfg->>'staffExempt')::boolean, true) and public.is_platform_staff(p_user) then
    v_exempt := true;
  end if;
  return jsonb_build_object(
    'enabled', v_on,
    'exempt', v_exempt,
    'maxDevices', coalesce(nullif(v_lvl->>'maxDevices','')::int,
                           nullif(v_cfg->'defaults'->>'maxDevices','')::int, 5),
    'maxStreams', coalesce(nullif(v_lvl->>'maxStreams','')::int,
                           nullif(v_cfg->'defaults'->>'maxStreams','')::int, 2),
    'streamReleaseMinutes', coalesce(nullif(v_cfg->>'streamReleaseMinutes','')::int, 5),
    'onDeviceLimit', case when v_cfg->>'onDeviceLimit' = 'evict_oldest'
                          then 'evict_oldest' else 'block' end
  );
end;
$$;
revoke all on function public._access_limits_for(uuid) from public, anon, authenticated;

-- Revoke a device: mark revoked, delete its auth session (+ refresh tokens via
-- cascade) and its user_devices row, end its leases. Internal only.
create or replace function public._access_revoke_device(p_user uuid, p_device text, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_sid uuid;
begin
  update public.access_devices
     set revoked_at = now()
   where user_id = p_user and device_id = p_device
  returning session_id into v_sid;
  if v_sid is not null then
    delete from public.user_devices where session_id = v_sid and user_id = p_user;
    delete from auth.refresh_tokens where session_id = v_sid;
    delete from auth.sessions where id = v_sid and user_id = p_user;
  end if;
  update public.stream_leases
     set ended_at = now(), ended_reason = p_reason
   where user_id = p_user and device_id = p_device and ended_at is null;
end;
$$;
revoke all on function public._access_revoke_device(uuid, text, text) from public, anon, authenticated;

/* ---- 4. my_access_limits ------------------------------------------------- */
create or replace function public.my_access_limits()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  return public._access_limits_for(auth.uid());
end;
$$;

/* ---- 5. device_checkin ---------------------------------------------------- */
create or replace function public.device_checkin(p_device_id text, p_platform text, p_name text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_sid     uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  v_lim     jsonb;
  v_enforce boolean;
  v_max     int;
  v_known   boolean;
  v_count   int;
  v_oldest  text;
  v_reason  text := null;
  v_ok      boolean := true;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if p_device_id is null or length(p_device_id) < 8 then raise exception 'Invalid device id'; end if;

  -- serialise concurrent check-ins of the same user
  perform pg_advisory_xact_lock(hashtext('access_devices:' || v_uid::text));

  v_lim     := public._access_limits_for(v_uid);
  v_max     := (v_lim->>'maxDevices')::int;
  v_enforce := (v_lim->>'enabled')::boolean and not (v_lim->>'exempt')::boolean;

  -- "known" = already an active device (not revoked, seen within 30 days)
  select exists (
    select 1 from public.access_devices
     where user_id = v_uid and device_id = p_device_id
       and revoked_at is null and last_seen_at > now() - interval '30 days'
  ) into v_known;

  if not v_known and v_enforce then
    select count(*) into v_count from public.access_devices
     where user_id = v_uid and device_id <> p_device_id
       and revoked_at is null and last_seen_at > now() - interval '30 days';

    if v_count >= v_max then
      if v_lim->>'onDeviceLimit' = 'evict_oldest' then
        -- evict as many oldest as needed (limit may have been lowered)
        for v_oldest in
          select device_id from public.access_devices
           where user_id = v_uid and device_id <> p_device_id
             and revoked_at is null and last_seen_at > now() - interval '30 days'
           order by last_seen_at asc
           limit (v_count - v_max + 1)
        loop
          perform public._access_revoke_device(v_uid, v_oldest, 'device_evicted');
        end loop;
        v_reason := 'evicted_oldest';
      else
        v_ok := false;
        v_reason := 'device_limit';
      end if;
    end if;
  end if;

  if v_ok then
    insert into public.access_devices as d (user_id, device_id, platform, name, session_id, last_seen_at, revoked_at)
    values (v_uid, p_device_id, left(p_platform, 32), left(p_name, 120), v_sid, now(), null)
    on conflict (user_id, device_id) do update set
      platform     = coalesce(excluded.platform, d.platform),
      name         = coalesce(excluded.name, d.name),
      session_id   = coalesce(excluded.session_id, d.session_id),
      last_seen_at = now(),
      revoked_at   = null;
  end if;

  return jsonb_build_object(
    'ok', v_ok,
    'limit', case when v_enforce then v_max else null end,
    'reason', v_reason,
    'devices', coalesce((
      select jsonb_agg(jsonb_build_object(
               'device_id', d.device_id, 'name', d.name, 'platform', d.platform,
               'last_seen_at', d.last_seen_at, 'current', d.device_id = p_device_id)
             order by d.last_seen_at desc)
        from public.access_devices d
       where d.user_id = v_uid and d.revoked_at is null
         and d.last_seen_at > now() - interval '30 days'), '[]'::jsonb)
  );
end;
$$;

/* ---- 6. device_sign_out --------------------------------------------------- */
create or replace function public.device_sign_out(p_device_id text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if not exists (select 1 from public.access_devices where user_id = v_uid and device_id = p_device_id) then
    return jsonb_build_object('ok', false);
  end if;
  perform public._access_revoke_device(v_uid, p_device_id, 'device_signed_out');
  return jsonb_build_object('ok', true);
end;
$$;

/* ---- 7. streams ------------------------------------------------------------ */
create or replace function public._stream_active_list(p_user uuid)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'lease_id', l.id, 'device_id', l.device_id, 'device_name', d.name,
           'lesson_id', l.lesson_id, 'heartbeat_at', l.heartbeat_at)
         order by l.started_at), '[]'::jsonb)
    from public.stream_leases l
    left join public.access_devices d on d.user_id = l.user_id and d.device_id = l.device_id
   where l.user_id = p_user and l.ended_at is null;
$$;
revoke all on function public._stream_active_list(uuid) from public, anon, authenticated;

create or replace function public.stream_start(p_device_id text, p_lesson_id uuid)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_lim     jsonb;
  v_enforce boolean;
  v_max     int;
  v_lease   uuid;
  v_count   int;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if p_device_id is null or p_device_id = '' then raise exception 'Invalid device id'; end if;
  perform pg_advisory_xact_lock(hashtext('stream_leases:' || v_uid::text));

  v_lim     := public._access_limits_for(v_uid);
  v_max     := (v_lim->>'maxStreams')::int;
  v_enforce := (v_lim->>'enabled')::boolean and not (v_lim->>'exempt')::boolean;

  -- release stale leases (app crashed / lost network)
  update public.stream_leases
     set ended_at = now(), ended_reason = 'expired'
   where user_id = v_uid and ended_at is null
     and heartbeat_at < now() - make_interval(mins => (v_lim->>'streamReleaseMinutes')::int);

  -- same device already streaming → reuse (switching lesson)
  select id into v_lease from public.stream_leases
   where user_id = v_uid and device_id = p_device_id and ended_at is null
   order by started_at desc limit 1;

  if v_lease is not null then
    update public.stream_leases set lesson_id = p_lesson_id, heartbeat_at = now() where id = v_lease;
  else
    select count(*) into v_count from public.stream_leases where user_id = v_uid and ended_at is null;
    if v_enforce and v_count >= v_max then
      return jsonb_build_object('ok', false, 'lease_id', null, 'limit', v_max,
                                'active', public._stream_active_list(v_uid));
    end if;
    insert into public.stream_leases (user_id, device_id, lesson_id)
    values (v_uid, p_device_id, p_lesson_id) returning id into v_lease;
  end if;

  return jsonb_build_object('ok', true, 'lease_id', v_lease,
                            'limit', case when v_enforce then v_max else null end,
                            'active', public._stream_active_list(v_uid));
end;
$$;

create or replace function public.stream_heartbeat(p_lease_id uuid)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.stream_leases;
  v_rel int;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  select * into v_row from public.stream_leases where id = p_lease_id and user_id = v_uid for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'ended', 'detail', 'not_found'); end if;
  if v_row.ended_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'ended', 'detail', v_row.ended_reason);
  end if;
  v_rel := (public._access_limits_for(v_uid)->>'streamReleaseMinutes')::int;
  if v_row.heartbeat_at < now() - make_interval(mins => v_rel) then
    update public.stream_leases set ended_at = now(), ended_reason = 'expired' where id = p_lease_id;
    return jsonb_build_object('ok', false, 'reason', 'ended', 'detail', 'expired');
  end if;
  update public.stream_leases set heartbeat_at = now() where id = p_lease_id;
  return jsonb_build_object('ok', true, 'reason', null);
end;
$$;

create or replace function public.stream_stop(p_lease_id uuid)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  update public.stream_leases set ended_at = now(), ended_reason = 'stopped'
   where id = p_lease_id and user_id = auth.uid() and ended_at is null;
  return jsonb_build_object('ok', true);
end;
$$;

-- Take over: end one of MY other leases so this device can start.
create or replace function public.stream_end_other(p_lease_id uuid)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  update public.stream_leases set ended_at = now(), ended_reason = 'taken_over'
   where id = p_lease_id and user_id = auth.uid() and ended_at is null;
  return jsonb_build_object('ok', found);
end;
$$;

/* ---- 8. staff overview ---------------------------------------------------- */
create or replace function public.admin_access_overview()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_rel int;
begin
  if not public.is_platform_staff() then raise exception 'Not allowed'; end if;
  select coalesce(nullif(value->>'streamReleaseMinutes','')::int, 5) into v_rel
    from public.system_settings where key = 'access_limits';
  v_rel := coalesce(v_rel, 5);
  return jsonb_build_object(
    'activeStreams', (select count(*) from public.stream_leases
                       where ended_at is null and heartbeat_at > now() - make_interval(mins => v_rel)),
    'streamingUsers', (select count(distinct user_id) from public.stream_leases
                       where ended_at is null and heartbeat_at > now() - make_interval(mins => v_rel)),
    'activeDevices', (select count(*) from public.access_devices
                       where revoked_at is null and last_seen_at > now() - interval '30 days'),
    'usersAtDeviceLimit', (
      select count(*) from (
        select d.user_id, count(*) as n
          from public.access_devices d
         where d.revoked_at is null and d.last_seen_at > now() - interval '30 days'
         group by d.user_id) t
       where t.n >= (public._access_limits_for(t.user_id)->>'maxDevices')::int)
  );
end;
$$;

/* ---- 9. grants -------------------------------------------------------------
   `revoke from public` alone does NOT block anon on Supabase (explicit grants
   via default privileges) — revoke from anon and authenticated explicitly, then
   grant authenticated. */
do $$
declare f text;
begin
  foreach f in array array[
    'public.my_access_limits()',
    'public.device_checkin(text, text, text)',
    'public.device_sign_out(text)',
    'public.stream_start(text, uuid)',
    'public.stream_heartbeat(uuid)',
    'public.stream_stop(uuid)',
    'public.stream_end_other(uuid)',
    'public.admin_access_overview()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
