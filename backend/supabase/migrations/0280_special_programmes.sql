-- 0280 — special programmes: courses open only to hand-picked groups of members.
--
-- WHAT
--   • access_groups          a named group of people ("Mentor Circle 2027"), with an optional
--                            default end date / default months for people added to it.
--   • access_group_members   many-to-many: who is in which group, each with their OWN end date
--                            (valid_until, null = no limit), where they came from and who added them.
--   • courses.audience_groups  empty = an ordinary course (nothing changes);
--                            non-empty = a SPECIAL PROGRAMME: visible and enrollable only to staff,
--                            the author, and members of ANY listed group. Level / membership /
--                            batch rules still apply on top (AND).
--
-- WHY NOT member_memberships.batch_id / lms_valid_until
--   A member has exactly one batch; putting them in a programme through it would move them out of
--   their cohort. And lms_valid_until is GLOBAL: a programme's expiry there would cut every course.
--   A programme's end date ends access to that programme's courses only.
--
-- ENFORCEMENT (database, so web, app and secure video agree)
--   • p_course_read       hides a special course from anyone not in one of its groups. A member
--                         whose date has passed still SEES the course (so the course page can say
--                         "your access ended on …"); they cannot enrol or open lessons.
--   • lesson_access_state refuses lessons (free previews included) to non-members ('not in group')
--                         and to members whose date has passed ('group access expired').
--   • p_les_read          the free-preview shortcut no longer applies to special courses.
--   • enrolment trigger   'not_in_group' / 'group_access_expired' (hints group_required /
--                         group_access_expired), same style as tier/batch.
--   Staff and the author always pass.
--
-- WRITES: only through the admin-ops edge function (service role). No client write path.

begin;

-- 1. tables ------------------------------------------------------------------
create table if not exists public.access_groups (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null check (length(btrim(name)) between 1 and 80),
  description          text,
  default_valid_until  date,
  default_valid_months integer check (default_valid_months is null or default_valid_months between 1 and 120),
  active               boolean not null default true,
  created_by           uuid references auth.users(id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
-- "Mentor Circle", "mentor circle" and " MENTOR  CIRCLE " are one group.
create unique index if not exists uq_access_groups_name
  on public.access_groups (lower(regexp_replace(btrim(name), '\s+', ' ', 'g')));

create table if not exists public.access_group_members (
  group_id    uuid not null references public.access_groups(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  valid_until timestamptz,
  source      text not null default 'manual' check (source in ('manual', 'import', 'bulk')),
  added_by    uuid references auth.users(id) on delete set null,
  added_at    timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists idx_access_group_members_user  on public.access_group_members (user_id);
create index if not exists idx_access_group_members_valid on public.access_group_members (valid_until);

alter table public.courses
  add column if not exists audience_groups uuid[] not null default '{}';
comment on column public.courses.audience_groups is
  'Special programme: when non-empty, only staff, the author and members of ANY of these access_groups (with an unexpired row) may see/enrol. Empty = ordinary course. Combined with level/tier/batch by AND. Migration 0280.';
create index if not exists courses_audience_groups_idx on public.courses using gin (audience_groups);

-- 2. who may read / write ---------------------------------------------------------
alter table public.access_groups        enable row level security;
alter table public.access_group_members enable row level security;

-- Supabase's default privileges give anon/authenticated ALL on every new table: revoke FIRST.
revoke all on public.access_groups, public.access_group_members from anon, authenticated;
grant select on public.access_groups, public.access_group_members to authenticated;

drop policy if exists p_access_group_members_read on public.access_group_members;
create policy p_access_group_members_read on public.access_group_members for select to authenticated using (
  user_id = (select auth.uid())
  or (select public.has_platform_permission('users.read'))
  or (select public.has_platform_permission('learning.view'))
);

drop policy if exists p_access_groups_read on public.access_groups;
create policy p_access_groups_read on public.access_groups for select to authenticated using (
  (select public.has_platform_permission('users.read'))
  or (select public.has_platform_permission('learning.write'))
  or (select public.has_platform_permission('learning.view'))
  or exists (select 1 from public.access_group_members m
              where m.group_id = access_groups.id and m.user_id = (select auth.uid()))
);
-- No insert/update/delete policy and no write grant: every write goes through admin-ops.

-- 3. the rule --------------------------------------------------------------------
/* For one user and a course's group list:
     null                    = allowed (list empty, or an unexpired row in an active listed group)
     'group'                 = not in any active listed group
     'group_expired'         = in one or more, but every date has passed
   Service-role / definer use only: it takes an arbitrary user id. */
create or replace function public.access_group_block(p_groups uuid[], p_user uuid)
returns text
language sql stable security definer set search_path = public as $$
  select case
    when coalesce(cardinality(p_groups), 0) = 0 then null
    when p_user is null then 'group'
    when exists (select 1 from public.access_group_members m
                   join public.access_groups g on g.id = m.group_id and g.active
                  where m.user_id = p_user and m.group_id = any (p_groups)
                    and (m.valid_until is null or m.valid_until >= now())) then null
    when exists (select 1 from public.access_group_members m
                   join public.access_groups g on g.id = m.group_id and g.active
                  where m.user_id = p_user and m.group_id = any (p_groups)) then 'group_expired'
    else 'group'
  end;
$$;

/* For the courses read policy: may the CALLER see a course with these groups?
   Membership of an active listed group with ANY date (an expired member still sees the course to
   be told it ended). Bound to auth.uid(), so it reveals nothing about anyone else. */
create or replace function public.special_course_visible(p_groups uuid[])
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(cardinality(p_groups), 0) = 0
      or exists (select 1 from public.access_group_members m
                   join public.access_groups g on g.id = m.group_id and g.active
                  where m.user_id = (select auth.uid()) and m.group_id = any (p_groups));
$$;

/* For the lesson read policy's free-preview shortcut: is this module in a special course? */
create or replace function public.module_is_special(p_module uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select coalesce(cardinality(c.audience_groups), 0) > 0
                     from public.course_modules m join public.courses c on c.id = m.course_id
                    where m.id = p_module), false);
$$;

-- 4. courses: hidden from non-members -----------------------------------------------
-- Same as 0094 for every ordinary course (cardinality = 0 short-circuits); special courses
-- additionally need group membership. Author and staff unchanged.
drop policy if exists p_course_read on public.courses;
create policy p_course_read on public.courses for select
  using (
    ((status = 'published')
      and (coalesce(cardinality(audience_groups), 0) = 0 or public.special_course_visible(audience_groups)))
    or (author_id = (select auth.uid()))
    or (select public.is_platform_staff())
  );

-- 5. lessons ---------------------------------------------------------------------
-- 0276 body, plus the group check before the free-preview return (author/staff bypass).
create or replace function public.lesson_access_state(p_lesson uuid, p_user uuid)
returns table(unlocked boolean, reason text, blocked_by uuid)
language plpgsql stable security definer set search_path = public as $$
declare
  v_course      uuid;
  v_author      uuid;
  v_sequential  boolean;
  v_chapter_seq boolean;
  v_is_preview  boolean;
  v_enrolled    boolean;
  v_release     timestamptz;
  v_prev        uuid;
  v_prev_done   timestamptz;
  v_mod_pos     integer;
  v_mod_id      uuid;
  v_prev_mod    uuid;
  v_block       uuid;
  v_groups      uuid[];
  v_gblock      text;
begin
  select c.id, c.author_id, coalesce(c.sequential_unlock, false),
         coalesce(c.chapter_sequential, false), coalesce(l.is_preview, false),
         m.position, m.id, coalesce(c.audience_groups, '{}')
    into v_course, v_author, v_sequential, v_chapter_seq, v_is_preview, v_mod_pos, v_mod_id, v_groups
    from public.lessons l
    join public.course_modules m on m.id = l.module_id
    join public.courses c        on c.id = m.course_id
   where l.id = p_lesson;

  if v_course is null then
    return query select false, 'no such lesson', null::uuid;
    return;
  end if;

  -- Special programme (0280): only group members, previews included. Author and staff pass.
  -- `is true` everywhere: a course with no author (author_id null) must not turn the whole
  -- bypass into NULL, which `not (...)` would keep NULL and silently skip the check.
  if cardinality(v_groups) > 0
     and not coalesce(p_user is not null
              and ((p_user = v_author) is true
                   or ((p_user = (select auth.uid())) is true and public.has_platform_permission('learning.view') is true)), false) then
    v_gblock := public.access_group_block(v_groups, p_user);
    if v_gblock = 'group_expired' then
      return query select false, 'group access expired', null::uuid;
      return;
    elsif v_gblock is not null then
      return query select false, 'not in group', null::uuid;
      return;
    end if;
  end if;

  if v_is_preview then
    return query select true, 'preview', null::uuid;
    return;
  end if;

  if p_user is null then
    return query select false, 'not signed in', null::uuid;
    return;
  end if;

  if p_user = v_author
     or (p_user = (select auth.uid()) and public.has_platform_permission('learning.view')) then
    return query select true, 'open', null::uuid;
    return;
  end if;

  select true into v_enrolled
    from public.enrollments e
   where e.course_id = v_course and e.user_id = p_user;

  if not coalesce(v_enrolled, false) then
    return query select false, 'not enrolled', null::uuid;
    return;
  end if;

  if public.lms_access_expired(p_user) then
    return query select false, 'access expired', null::uuid;
    return;
  end if;

  v_release := public.lesson_release_at(p_lesson, p_user);
  if v_release is not null and v_release > now() then
    return query select false, 'scheduled', null::uuid;
    return;
  end if;

  if v_sequential then
    select l.id into v_prev
      from public.lessons l
      join public.course_modules m on m.id = l.module_id
     where m.course_id = v_course
       and not coalesce(l.is_preview, false)
       and (m.position, l.position) <
           (select m2.position, l2.position
              from public.lessons l2
              join public.course_modules m2 on m2.id = l2.module_id
             where l2.id = p_lesson)
     order by m.position desc, l.position desc
     limit 1;

    if v_prev is not null then
      select lp.completed_at into v_prev_done
        from public.lesson_progress lp
       where lp.lesson_id = v_prev and lp.user_id = p_user;

      if v_prev_done is null then
        return query select false, 'finish the previous lesson', v_prev;
        return;
      end if;
    end if;
  end if;

  if v_chapter_seq then
    select m.id into v_prev_mod
      from public.course_modules m
     where m.course_id = v_course
       and exists (select 1 from public.lessons x where x.module_id = m.id)
       and (m.position, m.id) < (v_mod_pos, v_mod_id)
     order by m.position desc, m.id desc
     limit 1;

    if v_prev_mod is not null then
      select l.id into v_block
        from public.lessons l
        left join public.lesson_progress lp
          on lp.lesson_id = l.id and lp.user_id = p_user
       where l.module_id = v_prev_mod
         and not coalesce(l.is_preview, false)
         and lp.completed_at is null
       order by l.position, l.id
       limit 1;

      if v_block is not null then
        return query select false, 'finish the previous chapter', v_block;
        return;
      end if;
    end if;
  end if;

  return query select true, 'open', null::uuid;
end;
$$;

-- Same as 0236 except the preview shortcut skips special courses (members get previews via
-- lesson_unlocked, which now applies the group rule).
drop policy if exists p_les_read on public.lessons;
create policy p_les_read on public.lessons for select
  using (
    (coalesce(is_preview, false) and not public.module_is_special(module_id))
    or public.lesson_unlocked(id, (select auth.uid()))
    or exists (
      select 1 from public.course_modules m
      join public.courses c on c.id = m.course_id
      where m.id = lessons.module_id and c.author_id = (select auth.uid())
    )
    or (select public.has_platform_permission('learning.view'))
  );

-- 6. enrolment ---------------------------------------------------------------------
create or replace function public.course_audience_block(p_course uuid, p_user uuid)
returns text
language plpgsql stable security definer set search_path = public as $$
declare
  c public.courses%rowtype;
  v_tier text;
  v_batch uuid;
  v_g text;
begin
  select * into c from public.courses where id = p_course;
  if not found then return 'missing'; end if;

  -- Special programme first: a non-member should hear "not in this programme", not a level message.
  v_g := public.access_group_block(c.audience_groups, p_user);
  if v_g is not null then return v_g; end if;

  if not public.audience_allows(c.audience_all, c.audience_levels, p_user) then return 'level'; end if;

  if coalesce(array_length(c.audience_tiers, 1), 0) > 0 then
    if p_user is null then return 'tier'; end if;
    select coalesce(m.membership_tier, 'general') into v_tier from public.member_memberships m where m.user_id = p_user;
    if not coalesce(v_tier, 'general') = any (c.audience_tiers) then return 'tier'; end if;
  end if;

  if coalesce(array_length(c.audience_batches, 1), 0) > 0 then
    if p_user is null then return 'batch'; end if;
    select m.batch_id into v_batch from public.member_memberships m where m.user_id = p_user;
    if v_batch is null or not v_batch = any (c.audience_batches) then return 'batch'; end if;
  end if;

  return null;
end;
$$;

create or replace function public.tg_enrollment_level_gate()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_block  text;
  v_levels text[];
begin
  if (select auth.role()) = 'service_role' then return new; end if;
  if public.is_platform_staff() then return new; end if;

  if public.lms_access_expired(new.user_id) then
    raise exception 'Your LMS access has ended. Contact the team to renew it.'
      using errcode = '42501', hint = 'access_expired',
            detail = '{"feature":"lms.course","reason":"access_expired"}';
  end if;

  v_block := public.course_audience_block(new.course_id, new.user_id);
  if v_block is null then return new; end if;

  if v_block = 'group' then
    raise exception 'This course is part of a special programme you are not in'
      using errcode = '42501', hint = 'group_required',
            detail = '{"feature":"lms.course","reason":"not_in_group"}';
  elsif v_block = 'group_expired' then
    raise exception 'Your access to this programme has ended. Contact the team to renew it.'
      using errcode = '42501', hint = 'group_access_expired',
            detail = '{"feature":"lms.course","reason":"group_access_expired"}';
  elsif v_block = 'tier' then
    raise exception 'This course is not open to your membership'
      using errcode = '42501', hint = 'tier_required',
            detail = '{"feature":"lms.course","reason":"not_in_tier"}';
  elsif v_block = 'batch' then
    raise exception 'This course is not open to your batch'
      using errcode = '42501', hint = 'batch_required',
            detail = '{"feature":"lms.course","reason":"not_in_batch"}';
  end if;

  select audience_levels into v_levels from public.courses where id = new.course_id;
  raise exception 'This course is not open to % members', upper(coalesce(public.member_level(new.user_id), 'boss'))
    using errcode = '42501', hint = 'level_required',
          detail = format('{"feature":"lms.course","reason":"not_in_level","levels":"%s"}',
                          array_to_string(coalesce(v_levels, '{}'::text[]), ','));
end;
$$;

-- 7. what the signed-in member sees -------------------------------------------------
/* The caller's access to one special course: null when the course is not special (or not
   visible). { special, valid_until (null = no limit), expired, groups: [names] } — valid_until is
   the LATEST date across the course's groups the caller is in. */
create or replace function public.my_course_group_access(p_course uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with c as (
    select audience_groups from public.courses
     where id = p_course and coalesce(cardinality(audience_groups), 0) > 0
  ), mine as (
    select m.valid_until, g.name
      from c, public.access_group_members m
      join public.access_groups g on g.id = m.group_id and g.active
     where m.user_id = (select auth.uid()) and m.group_id = any (c.audience_groups)
  )
  select case when not exists (select 1 from c) or not exists (select 1 from mine) then null
    else jsonb_build_object(
      'special', true,
      'valid_until', case when bool_or(valid_until is null) then null else max(valid_until) end,
      'expired', not bool_or(valid_until is null or valid_until >= now()),
      'groups', jsonb_agg(name order by name))
    end
  from mine;
$$;

/* Every group the caller is in, for "my programmes" and to annotate course cards in one read. */
create or replace function public.my_access_groups()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'group_id', g.id, 'name', g.name, 'valid_until', m.valid_until,
           'expired', coalesce(m.valid_until < now(), false)) order by g.name), '[]'::jsonb)
    from public.access_group_members m
    join public.access_groups g on g.id = m.group_id and g.active
   where m.user_id = (select auth.uid());
$$;

-- 8. staff writes (service role only, from admin-ops) ----------------------------------
/* Add or update members of one group. Rows: { user_id, valid_until?, clear_validity? }.
     New member:      valid_until given → it; clear_validity → no limit; otherwise the group's
                      default (fixed date, else months from today), else no limit.
     Existing member: valid_until given → replaces; clear_validity → no limit; otherwise KEPT.
   So a re-import with a blank cell never shortens or erases anyone's date. Idempotent. */
create or replace function public.admin_access_group_upsert(p_group uuid, p_rows jsonb, p_actor uuid, p_source text default 'manual')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  g public.access_groups%rowtype;
  r jsonb;
  v_id uuid;
  cur public.access_group_members%rowtype;
  v_until timestamptz;
  v_default timestamptz;
  v_source text := case when p_source in ('manual', 'import', 'bulk') then p_source else 'manual' end;
  n_added int := 0; n_updated int := 0; n_same int := 0; n_missing int := 0;
  added_ids uuid[] := '{}';
  changes jsonb := '[]'::jsonb;
begin
  select * into g from public.access_groups where id = p_group;
  if not found then raise exception 'no such group'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    return jsonb_build_object('added', 0, 'updated', 0, 'unchanged', 0, 'missing', 0);
  end if;

  v_default := case
    when g.default_valid_until is not null then public.end_of_day_ist(g.default_valid_until)
    when g.default_valid_months is not null then public.end_of_day_ist((current_date + make_interval(months => g.default_valid_months))::date)
  end;

  for r in select * from jsonb_array_elements(p_rows) loop
    v_id := nullif(r->>'user_id', '')::uuid;
    if v_id is null or not exists (select 1 from public.profiles where id = v_id) then
      n_missing := n_missing + 1; continue;
    end if;

    select * into cur from public.access_group_members where group_id = p_group and user_id = v_id;
    if not found then
      v_until := case
        when nullif(r->>'valid_until', '') is not null then (r->>'valid_until')::timestamptz
        when coalesce((r->>'clear_validity')::boolean, false) then null
        else v_default end;
      insert into public.access_group_members (group_id, user_id, valid_until, source, added_by)
      values (p_group, v_id, v_until, v_source, p_actor)
      on conflict (group_id, user_id) do nothing;
      n_added := n_added + 1; added_ids := added_ids || v_id;
    else
      if nullif(r->>'valid_until', '') is not null then v_until := (r->>'valid_until')::timestamptz;
      elsif coalesce((r->>'clear_validity')::boolean, false) then v_until := null;
      else v_until := cur.valid_until;
      end if;
      if v_until is distinct from cur.valid_until then
        update public.access_group_members set valid_until = v_until, updated_at = now()
         where group_id = p_group and user_id = v_id;
        n_updated := n_updated + 1;
        changes := changes || jsonb_build_object('user_id', v_id, 'from', cur.valid_until, 'to', v_until);
      else
        n_same := n_same + 1;
      end if;
    end if;
  end loop;

  return jsonb_build_object('added', n_added, 'updated', n_updated, 'unchanged', n_same, 'missing', n_missing,
                            'added_ids', to_jsonb(added_ids), 'changes', changes, 'default_valid_until', v_default);
end;
$$;

/* Counts for the admin list: members, active, expired, ending in 30 days, linked courses. */
create or replace function public.admin_access_group_stats()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', g.id,
           'members',      coalesce(s.members, 0),
           'active_members', coalesce(s.active, 0),
           'expired',      coalesce(s.expired, 0),
           'expiring_30d', coalesce(s.expiring, 0),
           'courses', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'status', c.status) order by c.title)
                                  from public.courses c where g.id = any (c.audience_groups)), '[]'::jsonb))
         order by g.created_at desc), '[]'::jsonb)
    from public.access_groups g
    left join (
      select group_id,
             count(*) as members,
             count(*) filter (where valid_until is null or valid_until >= now()) as active,
             count(*) filter (where valid_until < now()) as expired,
             count(*) filter (where valid_until >= now() and valid_until < now() + interval '30 days') as expiring
        from public.access_group_members group by group_id
    ) s on s.group_id = g.id;
$$;

/* Phone match key: digits only, 00 / leading 0 dropped, +91/91 dropped from a 12-digit Indian
   number, so "+91 98765-43210", "098765 43210" and "9876543210" all give 9876543210.
   Mirrors phoneKey() in _shared/membership.ts. */
create or replace function public.phone_match_key(p text)
returns text
language sql immutable set search_path = public as $$
  with d as (select regexp_replace(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '^00+', '') as x),
       e as (select case when length(x) = 11 and left(x, 1) = '0' then substr(x, 2) else x end as x from d)
  select case
    when length(x) = 12 and left(x, 2) = '91' then substr(x, 3)
    when length(x) >= 8 then x
    else null end
  from e;
$$;

create index if not exists idx_profiles_phone_match_key on public.profiles (public.phone_match_key(phone));
create index if not exists idx_profiles_lower_email on public.profiles (lower(email));

/* Existing people by email and by phone, for the CSV match. Never creates anyone. */
create or replace function public.admin_match_people(p_emails text[], p_phones text[])
returns table(kind text, match_key text, user_id uuid, name text, email text, phone text)
language sql stable security definer set search_path = public as $$
  select 'email', lower(p.email), p.id, p.name, p.email, p.phone
    from public.profiles p
   where lower(p.email) = any (select lower(btrim(x)) from unnest(coalesce(p_emails, '{}')) x)
  union all
  select 'phone', public.phone_match_key(p.phone), p.id, p.name, p.email, p.phone
    from public.profiles p
   where public.phone_match_key(p.phone) = any (coalesce(p_phones, '{}'));
$$;

-- 9. grants ----------------------------------------------------------------------------
-- revoke from public does NOT remove Supabase's default anon/authenticated grants: name them.
revoke all on function public.access_group_block(uuid[], uuid)                       from public, anon, authenticated;
revoke all on function public.admin_access_group_upsert(uuid, jsonb, uuid, text)     from public, anon, authenticated;
revoke all on function public.admin_access_group_stats()                              from public, anon, authenticated;
revoke all on function public.admin_match_people(text[], text[])                     from public, anon, authenticated;
grant execute on function public.access_group_block(uuid[], uuid)                     to service_role;
grant execute on function public.admin_access_group_upsert(uuid, jsonb, uuid, text)   to service_role;
grant execute on function public.admin_access_group_stats()                            to service_role;
grant execute on function public.admin_match_people(text[], text[])                   to service_role;

-- Used inside RLS policies, so the caller's role must be able to execute them. Both answer only
-- about the caller (auth.uid()) or about a course's shape, never about another person.
revoke all on function public.special_course_visible(uuid[]) from public;
revoke all on function public.module_is_special(uuid)        from public;
grant execute on function public.special_course_visible(uuid[]) to anon, authenticated, service_role;
grant execute on function public.module_is_special(uuid)        to anon, authenticated, service_role;

revoke all on function public.my_course_group_access(uuid) from public, anon;
revoke all on function public.my_access_groups()           from public, anon;
grant execute on function public.my_course_group_access(uuid) to authenticated;
grant execute on function public.my_access_groups()           to authenticated;

-- course_audience_block / lesson_access_state / tg_enrollment_level_gate keep their existing grants
-- (create or replace preserves them; 0276 already revoked course_audience_block).

commit;
