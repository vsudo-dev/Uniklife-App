-- ============================================================================
--  Uniklife — 0065_locker.sql
--  Locker: a PIN-locked file manager for a business owner, in the workspace.
--
--  Security model — the PIN is a real access boundary, not a UI curtain:
--   • pin_hash is bcrypt (pgcrypto). Never stored in plaintext, never leaves
--     the database: locker_pins has RLS ON with NO policies, so only the
--     security-definer functions below can touch it.
--   • A 4-digit PIN is only 10,000 combinations, so verification is throttled
--     server-side: 5 failed attempts locks the locker for 15 minutes.
--   • Unlocking writes a short-lived session row. locker_files RLS *and* the
--     storage.objects SELECT policy both require an active session, so a signed
--     URL cannot even be minted while locked — holding a valid JWT is not
--     enough.
--   • The `locker` bucket is private. Reads are gated by the same unlock check,
--     so files are unreachable by URL guessing.
--
--  Note: Supabase installs pgcrypto into `extensions`, so every definer
--  function here needs `search_path = public, extensions` or crypt() is not
--  found. (0064 exists twice in this repo, hence 0065.)
-- ============================================================================

/* ------------------------------- tables ---------------------------------- */

create table if not exists public.locker_pins (
  business_id     uuid primary key references public.businesses(id) on delete cascade,
  pin_hash        text not null,
  failed_attempts int  not null default 0,
  locked_until    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
-- RLS on, no policies: unreachable except via the definer functions below.
alter table public.locker_pins enable row level security;

create table if not exists public.locker_sessions (
  business_id   uuid not null references public.businesses(id) on delete cascade,
  user_id       uuid not null references public.profiles(id) on delete cascade,
  unlocked_until timestamptz not null,
  primary key (business_id, user_id)
);
alter table public.locker_sessions enable row level security;

drop policy if exists p_locker_sessions_own on public.locker_sessions;
create policy p_locker_sessions_own on public.locker_sessions
  for select to authenticated using (user_id = (select auth.uid()));

create table if not exists public.locker_files (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name        text not null,
  path        text not null unique,          -- object path inside the locker bucket
  folder      text not null default '',      -- '' = root
  mime        text,
  size_bytes  bigint not null default 0,
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists locker_files_biz_idx
  on public.locker_files (business_id, folder, created_at desc);

alter table public.locker_files enable row level security;

/* ----------------------------- unlock check ------------------------------ */

-- True only when the caller owns the business AND has an unexpired unlock.
create or replace function public.locker_unlocked(p_business uuid)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select public.owns_business(p_business)
     and exists (
       select 1 from locker_sessions s
        where s.business_id = p_business
          and s.user_id = auth.uid()
          and s.unlocked_until > now()
     );
$$;

grant execute on function public.locker_unlocked(uuid) to authenticated;

-- Files are invisible while locked, even to the owner.
drop policy if exists p_locker_files_all on public.locker_files;
create policy p_locker_files_all on public.locker_files
  for all to authenticated
  using (public.locker_unlocked(business_id))
  with check (public.locker_unlocked(business_id));

/* ------------------------------ PIN functions ---------------------------- */

create or replace function public.locker_status(p_business uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare r record;
begin
  if not public.owns_business(p_business) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  select * into r from locker_pins where business_id = p_business;
  return jsonb_build_object(
    'hasPin',   r.business_id is not null,
    'unlocked', public.locker_unlocked(p_business),
    'lockedUntil', r.locked_until,
    'failedAttempts', coalesce(r.failed_attempts, 0)
  );
end;
$$;

-- Set the PIN. Allowed when none exists yet, or while already unlocked
-- (changing it) — never as a way to bypass an existing PIN.
create or replace function public.set_locker_pin(p_business uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare existing record;
begin
  if not public.owns_business(p_business) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_pin !~ '^[0-9]{4}$' then
    raise exception 'PIN must be 4 digits' using errcode = '22023';
  end if;
  select * into existing from locker_pins where business_id = p_business;
  if existing.business_id is not null and not public.locker_unlocked(p_business) then
    raise exception 'Unlock the locker before changing its PIN' using errcode = '42501';
  end if;

  insert into locker_pins (business_id, pin_hash, failed_attempts, locked_until, updated_at)
  values (p_business, crypt(p_pin, gen_salt('bf', 10)), 0, null, now())
  on conflict (business_id) do update
    set pin_hash = excluded.pin_hash,
        failed_attempts = 0,
        locked_until = null,
        updated_at = now();

  -- Setting a PIN unlocks the current session so the owner isn't locked out.
  insert into locker_sessions (business_id, user_id, unlocked_until)
  values (p_business, auth.uid(), now() + interval '30 minutes')
  on conflict (business_id, user_id) do update set unlocked_until = excluded.unlocked_until;

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.verify_locker_pin(p_business uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  r record;
  v_ok boolean;
begin
  if not public.owns_business(p_business) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  select * into r from locker_pins where business_id = p_business;
  if r.business_id is null then
    return jsonb_build_object('ok', false, 'error', 'No PIN set');
  end if;
  if r.locked_until is not null and r.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'Too many attempts',
                              'lockedUntil', r.locked_until);
  end if;

  v_ok := (r.pin_hash = crypt(p_pin, r.pin_hash));

  if not v_ok then
    -- 5 strikes → 15 minute cooldown. A 4-digit PIN needs this.
    update locker_pins
       set failed_attempts = failed_attempts + 1,
           locked_until = case when failed_attempts + 1 >= 5
                               then now() + interval '15 minutes' else null end
     where business_id = p_business
     returning * into r;
    return jsonb_build_object('ok', false, 'error', 'Incorrect PIN',
                              'attemptsLeft', greatest(0, 5 - r.failed_attempts),
                              'lockedUntil', r.locked_until);
  end if;

  update locker_pins set failed_attempts = 0, locked_until = null
   where business_id = p_business;

  insert into locker_sessions (business_id, user_id, unlocked_until)
  values (p_business, auth.uid(), now() + interval '30 minutes')
  on conflict (business_id, user_id) do update set unlocked_until = excluded.unlocked_until;

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.lock_locker(p_business uuid)
returns void
language sql
security definer
set search_path = public, extensions
as $$
  delete from locker_sessions
   where business_id = p_business and user_id = auth.uid();
$$;

/* --------------------------- PIN reset via OTP --------------------------- */

-- Verifies a code the caller received on their OWN email, against the existing
-- auth_otp_challenges table, then sets a new PIN. We re-verify here rather than
-- calling auth-otp's verify, because that endpoint is unauthenticated and its
-- success path provisions users and mints sessions.
create or replace function public.reset_locker_pin_with_otp(
  p_business uuid,
  p_code     text,
  p_new_pin  text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_email text;
  c       record;
  v_salt  text;
  v_hash  text;
begin
  if not public.owns_business(p_business) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_new_pin !~ '^[0-9]{4}$' then
    raise exception 'PIN must be 4 digits' using errcode = '22023';
  end if;

  -- Identity comes from the verified session, never from the request.
  select lower(coalesce(p.email, u.email)) into v_email
    from profiles p
    left join auth.users u on u.id = p.id
   where p.id = auth.uid();
  if v_email is null then
    return jsonb_build_object('ok', false, 'error', 'No email on file');
  end if;

  select * into c
    from auth_otp_challenges
   where identity = v_email
     and channel = 'email'
     and consumed_at is null
   order by created_at desc
   limit 1;

  if c.id is null then
    return jsonb_build_object('ok', false, 'error', 'Request a code first');
  end if;
  if c.expires_at <= now() then
    return jsonb_build_object('ok', false, 'error', 'Code expired — request a new one');
  end if;
  if c.attempts >= c.max_attempts then
    return jsonb_build_object('ok', false, 'error', 'Too many attempts');
  end if;

  -- auth-otp stores `${salt}.${sha256(salt:code)}`
  v_salt := split_part(c.code_hash, '.', 1);
  v_hash := split_part(c.code_hash, '.', 2);

  if encode(digest(v_salt || ':' || p_code, 'sha256'), 'hex') <> v_hash then
    update auth_otp_challenges set attempts = attempts + 1 where id = c.id;
    return jsonb_build_object('ok', false, 'error', 'Incorrect code');
  end if;

  update auth_otp_challenges set consumed_at = now() where id = c.id;

  insert into locker_pins (business_id, pin_hash, failed_attempts, locked_until, updated_at)
  values (p_business, crypt(p_new_pin, gen_salt('bf', 10)), 0, null, now())
  on conflict (business_id) do update
    set pin_hash = excluded.pin_hash,
        failed_attempts = 0,
        locked_until = null,
        updated_at = now();

  insert into locker_sessions (business_id, user_id, unlocked_until)
  values (p_business, auth.uid(), now() + interval '30 minutes')
  on conflict (business_id, user_id) do update set unlocked_until = excluded.unlocked_until;

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.locker_status(uuid)                       to authenticated;
grant execute on function public.set_locker_pin(uuid, text)                to authenticated;
grant execute on function public.verify_locker_pin(uuid, text)             to authenticated;
grant execute on function public.lock_locker(uuid)                         to authenticated;
grant execute on function public.reset_locker_pin_with_otp(uuid, text, text) to authenticated;

/* ------------------------------ storage ---------------------------------- */

do $$
begin
  insert into storage.buckets (id, name, public)
  values ('locker', 'locker', false)          -- private: signed URLs only
  on conflict (id) do nothing;

  -- Object path is `<businessId>/...`, so the first folder segment identifies
  -- the owning business for every policy below.
  drop policy if exists p_locker_obj_read on storage.objects;
  create policy p_locker_obj_read on storage.objects for select to authenticated
    using (
      bucket_id = 'locker'
      and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
      and public.locker_unlocked(((storage.foldername(name))[1])::uuid)
    );

  drop policy if exists p_locker_obj_write on storage.objects;
  create policy p_locker_obj_write on storage.objects for insert to authenticated
    with check (
      bucket_id = 'locker'
      and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
      and public.locker_unlocked(((storage.foldername(name))[1])::uuid)
    );

  drop policy if exists p_locker_obj_delete on storage.objects;
  create policy p_locker_obj_delete on storage.objects for delete to authenticated
    using (
      bucket_id = 'locker'
      and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
      and public.locker_unlocked(((storage.foldername(name))[1])::uuid)
    );
exception when others then
  raise notice 'locker storage setup skipped: %', sqlerrm;
end $$;
