-- 0273 — business account control, and saved staff notes.
--
-- 1. businesses.status gains 'deactivated' (closed but kept, restorable), next to
--    draft / active / suspended ("On hold") / deleted. The public read policies
--    only show 'active' and 'draft', so a deactivated listing is hidden from
--    everyone but its owner and staff with no policy change.
--
-- 2. Owners can update their own business row, and nothing stopped them setting
--    status = 'active' on a business staff had suspended (a profile re-save does
--    exactly that), or setting verified = true on their own listing. A BEFORE
--    UPDATE trigger now keeps those two staff-only. It PRESERVES the old value
--    rather than raising, so an owner's normal profile save keeps working and
--    simply cannot lift a hold or self-verify. Service role, SQL sessions and
--    staff with businesses.write are exempt.
--
-- 3. admin_notes — private staff notes about a member or a business. Until now
--    the Notes tab kept them in browser memory and lost them on refresh. The
--    table has RLS on and NO policies, and all grants are revoked from anon and
--    authenticated, so it is reachable only through the admin-ops edge function
--    (service role), which checks staff permissions and writes an audit entry
--    for every add, edit, pin and delete.
--
-- No data is changed: every existing business is active and published.

begin;

-- 1 -------------------------------------------------------------------------
do $$
declare c text;
begin
  select conname into c
  from pg_constraint
  where conrelid = 'public.businesses'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%status%'
    and pg_get_constraintdef(oid) ilike '%draft%';
  if c is not null then
    execute format('alter table public.businesses drop constraint %I', c);
  end if;
end $$;

alter table public.businesses
  add constraint businesses_status_check
  check (status in ('draft', 'active', 'suspended', 'deactivated', 'deleted'));

-- 2 -------------------------------------------------------------------------
create or replace function public.tg_business_status_lock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select auth.role()) = 'service_role' then return new; end if;
  -- No JWT at all: SQL editor, migrations, cron. Anon cannot update businesses.
  if (select auth.uid()) is null then return new; end if;
  if public.has_platform_permission('businesses.write') then return new; end if;

  -- A hold / deactivation can only be lifted, or placed, by staff.
  if new.status is distinct from old.status
     and (old.status in ('suspended', 'deactivated') or new.status in ('suspended', 'deactivated')) then
    new.status := old.status;
  end if;

  -- Verification is granted by staff only (it can still be lost on its own).
  if new.verified is true and old.verified is distinct from true then
    new.verified := old.verified;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_business_status_lock on public.businesses;
create trigger trg_business_status_lock
  before update of status, verified on public.businesses
  for each row execute function public.tg_business_status_lock();

-- 3 -------------------------------------------------------------------------
create table if not exists public.admin_notes (
  id          uuid primary key default gen_random_uuid(),
  subject_type text not null check (subject_type in ('user', 'business')),
  subject_id  uuid not null,
  body        text not null check (length(btrim(body)) between 1 and 4000),
  pinned      boolean not null default false,
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz,
  edited      boolean not null default false
);

create index if not exists idx_admin_notes_subject
  on public.admin_notes (subject_type, subject_id, pinned desc, created_at desc);

alter table public.admin_notes enable row level security;

-- Supabase's default privileges hand anon/authenticated ALL on every new table.
-- Take it back: this table is service-role only.
revoke all on public.admin_notes from anon, authenticated;

comment on table public.admin_notes is
  'Private staff notes on a member or business. Service-role only (admin-ops edge function); every change is audit-logged. Migration 0273.';

commit;
