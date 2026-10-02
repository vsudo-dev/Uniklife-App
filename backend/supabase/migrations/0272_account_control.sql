-- 0272 — account control: a "deactivated" state, and a lock on who may change a status.
--
-- Until now profiles.account_status was only a label. Nothing stopped a
-- suspended or banned member signing in (the column only hid them from a few
-- directory lists), and nothing stopped a member writing 'active' onto their own
-- row: the owner-update policy has no column restriction, so a 'pending' member
-- could approve themselves through the REST API.
--
-- 1. Add 'deactivated' next to active / pending / suspended (shown as "On hold")
--    / banned. Deactivated = account closed but kept; the member can be
--    restored at any time.
-- 2. Lock account_status the same way 0260 locks the level: only the service
--    role (the admin-ops edge function), a SQL session with no JWT, or a staff
--    member holding users.write may change it. Real enforcement of a hold is the
--    auth-level ban the edge function sets (auth.users.banned_until), which a
--    member cannot touch; this trigger closes the self-approval hole.
--
-- No data backfill: every existing profile is 'active' and nobody is banned in
-- auth, so applying this changes nothing for current members.

begin;

do $$
declare c text;
begin
  select conname into c
  from pg_constraint
  where conrelid = 'public.profiles'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%account_status%';
  if c is not null then
    execute format('alter table public.profiles drop constraint %I', c);
  end if;
end $$;

alter table public.profiles
  add constraint profiles_account_status_check
  check (account_status in ('active', 'pending', 'suspended', 'deactivated', 'banned'));

create or replace function public.tg_profile_status_lock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.account_status is not distinct from old.account_status then
    return new;
  end if;
  if (select auth.role()) = 'service_role' then return new; end if;
  -- No JWT at all: SQL editor, migrations, cron. Anon cannot update profiles.
  if (select auth.uid()) is null then return new; end if;
  if public.has_platform_permission('users.write') then return new; end if;

  raise exception 'Account status can only be changed by staff'
    using errcode = '42501', hint = 'status_locked';
end;
$$;

drop trigger if exists trg_profile_status_lock on public.profiles;
create trigger trg_profile_status_lock
  before update of account_status on public.profiles
  for each row execute function public.tg_profile_status_lock();

commit;
