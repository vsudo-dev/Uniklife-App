-- 0263_fix_reserved_handle_trigger.sql
--
-- FIX: no new account could be created since 0254 (applied 2026-09-26).
--
-- 0254 added one trigger function for both `profiles` (column `handle`) and
-- `businesses` (column `slug`):
--
--     v text := case tg_table_name when 'profiles' then new.handle else new.slug end;
--
-- PL/pgSQL resolves every field an expression names, including the branch
-- that will not run. `profiles` has no `slug`, so on every profile insert it
-- raised 42703 `record "new" has no field "slug"`. handle_new_user() inserts
-- the profile inside the auth.users insert, so the whole account creation
-- failed with Supabase's generic "Database error creating new user": bulk
-- import, Add member, and OTP / Google signup alike. Profile handle UPDATEs
-- failed the same way.
--
-- Reading through to_jsonb(new) names no column at compile time, so the same
-- function stays correct on both tables. The rule itself is unchanged.

begin;

create or replace function public.trg_reject_reserved_handle()
returns trigger
language plpgsql
set search_path = ''
as $fn$
declare
  v text := case tg_table_name
              when 'profiles' then to_jsonb(new) ->> 'handle'
              else to_jsonb(new) ->> 'slug'
            end;
begin
  -- Staff can still hand out an official handle deliberately.
  if public.is_reserved_handle(v) and not coalesce(public.is_platform_staff(), false) then
    raise exception 'That name is reserved' using errcode = '23514';
  end if;
  return new;
end;
$fn$;

commit;
