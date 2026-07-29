-- ============================================================================
--  0111_uniklife_journey.sql — the Uniklife journey on a member's profile.
--
--  Uniklife runs five programmes, in order: BOSS → UBM → MSGB → SIP → VKM.
--  Which one a member has reached is part of who they are on this platform —
--  the old platform showed it as a progress rail on every profile, and it is
--  the first thing members look for on someone else's page.
--
--  Two columns rather than one, because "not enrolled" and "enrolled at the
--  first stage" are different facts and collapsing them would silently promote
--  every non-member to BOSS:
--
--    uniklife_enrolled  did they join the programme at all
--    uniklife_journey   how far they have got, null until they enrol
--
--  The rank is stored as a text key, not an integer, so a stage inserted in the
--  middle later does not renumber everyone. Ordering lives in journey_rank().
-- ============================================================================

alter table public.profiles
  add column if not exists uniklife_enrolled boolean not null default false,
  add column if not exists uniklife_journey  text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_uniklife_journey_check'
  ) then
    alter table public.profiles
      add constraint profiles_uniklife_journey_check
      check (uniklife_journey is null or uniklife_journey in ('boss','ubm','msgb','sip','vkm'));
  end if;
end $$;

comment on column public.profiles.uniklife_journey is
  'Uniklife programme reached: boss | ubm | msgb | sip | vkm (ascending). '
  'Null when the member is not enrolled.';
comment on column public.profiles.uniklife_enrolled is
  'Whether the member is enrolled with Uniklife at all. A member can be enrolled '
  'before a stage is recorded, which is why this is not derived from uniklife_journey.';

-- Admin filters and the directory both slice by stage; only enrolled rows matter.
create index if not exists profiles_uniklife_journey_idx
  on public.profiles (uniklife_journey)
  where uniklife_journey is not null;

/* ---- Ordering ------------------------------------------------------------
   Every surface that sorts or compares stages goes through this, so "is SIP
   above MSGB" has exactly one answer in the database, the web app and the
   Expo app. Unknown or null → 0, which sorts below BOSS.
------------------------------------------------------------------------- */

create or replace function public.uniklife_journey_rank(p_key text)
returns int
language sql
immutable
as $$
  select case lower(coalesce(p_key, ''))
    when 'boss' then 1
    when 'ubm'  then 2
    when 'msgb' then 3
    when 'sip'  then 4
    when 'vkm'  then 5
    else 0
  end;
$$;

grant execute on function public.uniklife_journey_rank(text) to anon, authenticated;

/* ---- Enrolment is implied by a stage -------------------------------------
   Setting a stage without the flag, or clearing the flag while a stage stays
   behind, would leave the profile telling two different stories. The import
   path and the admin both write these columns, so the rule is enforced here
   rather than trusted to every caller.
------------------------------------------------------------------------- */

create or replace function public.tg_uniklife_consistency()
returns trigger language plpgsql as $$
begin
  if new.uniklife_journey is not null then
    new.uniklife_journey := lower(new.uniklife_journey);
    new.uniklife_enrolled := true;
  elsif new.uniklife_enrolled is not true then
    new.uniklife_journey := null;
  end if;
  return new;
end; $$;

drop trigger if exists trg_uniklife_consistency on public.profiles;
create trigger trg_uniklife_consistency before insert or update of uniklife_journey, uniklife_enrolled
  on public.profiles
  for each row execute function public.tg_uniklife_consistency();
