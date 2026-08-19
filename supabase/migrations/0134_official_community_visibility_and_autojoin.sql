-- ============================================================================
-- 0134 — Official communities: a hide/show switch, and automatic district
--        membership.
--
-- Two owner asks, one subject:
--
--  1. Staff can HIDE an official community — it keeps existing, keeps its
--     members, keeps accumulating auto-joins, but stops appearing in member
--     lists until it is shown again. A district community being seeded is not
--     ready to be a ghost town in the directory.
--
--  2. Members are joined to their district's OFFICIAL community automatically,
--     from the same signals the platform already trusts: the city on their
--     profile, or the city on a business they own (both of which the GPS
--     pickers populate — a lat/lng is turned into a city at capture time, so
--     "GPS" arrives here as a city string too). Official communities only,
--     ever — a member is never auto-joined to somebody's private group.
--
-- The join logic is lifted verbatim from the bulk importer (0099), which has
-- been running this exact pattern in production: match district
-- case-insensitively, insert idempotently, count only joins that actually
-- happened. Auto-join only ever ADDS — moving cities joins the new district
-- and deliberately does not remove the old one; leaving a community is the
-- member's decision alone.
-- ============================================================================

/* ---- 1. The switch ------------------------------------------------------- */

alter table public.communities
  add column if not exists hidden boolean not null default false;

comment on column public.communities.hidden is
  'Staff-only: true removes the community from member-facing lists. Membership and content are untouched.';

/* Pin it for non-staff, exactly like verified/district — an owner must not be
   able to hide or unhide a community from the directory. */
create or replace function public.guard_community_official()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_privileged boolean := (auth.uid() is null) or coalesce(public.is_platform_staff(), false);
begin
  if v_privileged then
    if new.verified and (tg_op = 'INSERT' or not coalesce(old.verified, false)) then
      new.verified_at := coalesce(new.verified_at, now());
      new.verified_by := coalesce(new.verified_by, auth.uid());
    elsif not new.verified then
      new.verified_at := null;
      new.verified_by := null;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.verified := false;
    new.verified_at := null;
    new.verified_by := null;
    new.district := null;
    new.hidden := false;
  else
    new.verified := old.verified;
    new.verified_at := old.verified_at;
    new.verified_by := old.verified_by;
    new.district := old.district;
    new.hidden := old.hidden;
  end if;

  return new;
end;
$$;

/* The admin toggle's one call — staff re-checked server-side, mirroring
   p_community_set_official. */
create or replace function public.p_community_set_hidden(
  p_community uuid,
  p_hidden boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not coalesce(public.is_platform_staff(), false) then
    raise exception 'Only platform staff can hide or show communities'
      using errcode = '42501';
  end if;

  update public.communities
     set hidden = p_hidden,
         updated_at = now()
   where id = p_community
     and deleted_at is null;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Community not found');
  end if;
  return jsonb_build_object('ok', true, 'hidden', p_hidden);
end;
$$;

revoke all on function public.p_community_set_hidden(uuid, boolean) from public, anon;
grant execute on function public.p_community_set_hidden(uuid, boolean) to authenticated, service_role;

/* ---- 2. Auto-join -------------------------------------------------------- */

/* City → official community, conservatively. Exact district match first (the
   importer's rule), then a prefix for "Hyderabad, Telangana"-shaped values.
   Prefix, never contains: "Secunderabad" must not match "Hyderabad"'s tail,
   and a wrong auto-join is worse than a missed one. */
create or replace function public.official_community_for_city(p_city text)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id
    from public.communities
   where district is not null
     and verified
     and deleted_at is null
     and (
       lower(btrim(district)) = lower(btrim(p_city))
       or lower(btrim(p_city)) like lower(btrim(district)) || ',%'
       or lower(btrim(p_city)) like lower(btrim(district)) || ' %'
     )
   limit 1;
$$;

create or replace function public.auto_join_official_community(
  p_user uuid,
  p_city text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_community uuid;
begin
  if p_user is null or p_city is null or btrim(p_city) = '' then
    return;
  end if;

  v_community := public.official_community_for_city(p_city);
  if v_community is null then
    return;
  end if;

  insert into public.community_members (community_id, user_id, role)
  values (v_community, p_user, 'member')
  on conflict (community_id, user_id) do nothing;

  -- Count only a join that actually happened — the importer's rule, kept for
  -- the same reason: re-firing must not inflate member_count.
  if found then
    update public.communities
       set member_count = coalesce(member_count, 0) + 1,
           updated_at = now()
     where id = v_community;
  end if;
end;
$$;

/* Profile city set or changed → join that district's official community. */
create or replace function public.tg_autojoin_profile_city()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.auto_join_official_community(new.id, new.city);
  return new;
end;
$$;

drop trigger if exists trg_autojoin_profile_city on public.profiles;
create trigger trg_autojoin_profile_city
  after insert or update of city on public.profiles
  for each row
  when (new.city is not null and btrim(new.city) <> '')
  execute function public.tg_autojoin_profile_city();

/* Business city set or changed → join its OWNER. A business in Hyderabad is
   the owner trading in Hyderabad, whatever their home profile says. */
create or replace function public.tg_autojoin_business_city()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.auto_join_official_community(new.owner_id, new.city);
  return new;
end;
$$;

drop trigger if exists trg_autojoin_business_city on public.businesses;
create trigger trg_autojoin_business_city
  after insert or update of city on public.businesses
  for each row
  when (new.city is not null and btrim(new.city) <> '')
  execute function public.tg_autojoin_business_city();

/* ---- 3. Backfill --------------------------------------------------------- */

/* Everyone who already told us their city, joined once, idempotently. Both
   signals in one pass; the PK absorbs the overlap. */
insert into public.community_members (community_id, user_id, role)
select distinct c.id, s.user_id, 'member'::member_role
  from (
    select p.id as user_id, p.city from public.profiles p
      where p.city is not null and btrim(p.city) <> ''
    union
    select b.owner_id, b.city from public.businesses b
      where b.owner_id is not null and b.city is not null and btrim(b.city) <> ''
  ) s
  join public.communities c
    on c.district is not null
   and c.verified
   and c.deleted_at is null
   and (
     lower(btrim(c.district)) = lower(btrim(s.city))
     or lower(btrim(s.city)) like lower(btrim(c.district)) || ',%'
     or lower(btrim(s.city)) like lower(btrim(c.district)) || ' %'
   )
on conflict (community_id, user_id) do nothing;

/* After a bulk insert, incrementing would drift — recount official communities
   from the membership that actually exists. Official rows only: topic groups
   may carry display counts this migration has no business rewriting. */
update public.communities c
   set member_count = m.n,
       updated_at = now()
  from (
    select community_id, count(*)::int as n
      from public.community_members
     group by community_id
  ) m
 where m.community_id = c.id
   and c.district is not null
   and c.verified
   and c.deleted_at is null;
