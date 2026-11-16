-- ============================================================================
--  0254 — load hardening for ~1,000 concurrent users, and four access fixes
--
--  From the 2026-09-26 web ↔ mobile ↔ backend review. Checked against the
--  LIVE database before writing (pg_indexes, cron.job, the realtime
--  publication), not just against the migration files — several indexes the
--  files suggested were missing already exist live and are not repeated here.
--
--  LOAD
--   1. Notifications: the feed query is user_id + created_at DESC, but both
--      existing indexes lead with (user_id, read, …), which breaks the ordered
--      range scan — and they are exact duplicates of each other, doubling the
--      write cost of every notification. One replaces the pair.
--   2. profiles.trust_score DESC — the "top members" rail sorts on it.
--   3. posts / events read policies: `audience_allows(...)` is SECURITY
--      DEFINER (never inlined) and looked up the viewer's member level once
--      PER ROW. The level is now computed once per statement (initplan). The
--      events policy also had bare auth.uid()/is_platform_*() calls that 0057's
--      wrap never reached (it was created later). Semantics are unchanged —
--      see the note on each.
--   4. course_curriculum (0252) called lesson_access_state + lesson_release_at
--      per lesson, each re-reading the course, the enrolment and the previous
--      lesson: O(lessons²), ~600 statements for an 80-lesson course. Rewritten
--      as one set-based query with the identical rule order.
--   5. Old notifications are purged nightly (15 days, the app's own TTL). Every
--      browser used to run that DELETE on every refetch.
--   6. domain_events (the internal event bus) leaves the realtime publication:
--      no client listens, and each write was being fanned out to Realtime.
--
--  ACCESS
--   7. course_curriculum now answers only for a course the caller may see
--      (published, their own, or staff) — it used to outline drafts to anyone
--      holding the id.
--   8. lesson_unlocked(p_lesson, p_user) answered for ANY p_user, so anyone
--      with a profile id could probe another member's enrolment and progress.
--      It now answers only for the caller (or learning staff). RLS always
--      passes auth.uid(), so reads are unaffected. lesson_access_state and
--      lesson_release_at are internal-only now (no client calls them).
--   9. ensure_member_code / ensure_referral_code accepted any uid: any member
--      could read or mint another member's codes. Now caller-only (or staff);
--      internal callers with no signed-in user (triggers, imports) still work.
--      0040 had granted ensure_referral_code to anon explicitly — revoked.
--      unik_alloc (dynamic SQL) is internal-only.
--  10. Reserved handles are enforced in the database, on insert or change only
--      (one existing profile holds a reserved handle and is left alone). The
--      same 61 names as frontend/src/lib/usernames.ts and mobile/lib/onboarding.ts.
-- ============================================================================

begin;

-- ---------------------------------------------------------------- 1, 2
create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);
drop index if exists public.notifications_user_unread_idx;  -- exact duplicate of notifications_user_id_read_created_at_idx

create index if not exists profiles_trust_idx
  on public.profiles (trust_score desc);

-- ---------------------------------------------------------------- 3
-- Same meaning as audience_allows(all, levels, uid):
--   open when audience_all is not false; otherwise the viewer must be signed
--   in, levels must be non-empty, and their level must be in it. `x = any('{}')`
--   and `x = any(null)` are both not-true, which is the "reaches nobody" case.
drop policy if exists p_post_read on public.posts;
create policy p_post_read on public.posts for select
  using (
    ((admin_status = 'active')
     or (author_id = (select auth.uid()))
     or (select public.is_platform_staff()))
    and ((visibility = 'public'::public.visibility)
         or (author_id = (select auth.uid()))
         or ((visibility = any (array['connections'::public.visibility,
                                      'followers'::public.visibility,
                                      'communities'::public.visibility]))
             and public.is_connected(author_id))
         or (select public.is_platform_staff()))
    and (coalesce(audience_all, true)
         or ((select auth.uid()) is not null
             and (select public.member_level((select auth.uid()))) = any (audience_levels))
         or (author_id = (select auth.uid()))
         or (select public.is_platform_staff()))
  );

drop policy if exists p_event_read on public.events;
create policy p_event_read on public.events for select
  using (
    deleted_at is null
    and (
      admin_status in ('active', 'pending')
      or host_id = (select auth.uid())
      or (select public.is_platform_admin())
      or (select public.is_platform_staff())
    )
    and (
      coalesce(audience_all, true)
      or ((select auth.uid()) is not null
          and (select public.member_level((select auth.uid()))) = any (audience_levels))
      or host_id = (select auth.uid())
      or (select public.is_platform_staff())
    )
  );

-- ---------------------------------------------------------------- 4, 7
-- Rule order is exactly lesson_access_state's (0252):
--   preview → not signed in → author/learning staff → not enrolled →
--   scheduled (drip) → not sequential → first real lesson → previous done.
-- "Previous" skips free previews, as 0252 does.
drop function if exists public.course_curriculum(uuid);
create function public.course_curriculum(p_course uuid)
returns table (
  module_id uuid,
  module_title text,
  module_position integer,
  lesson_id uuid,
  lesson_title text,
  lesson_position integer,
  lesson_type text,
  duration_label text,
  is_preview boolean,
  unlocked boolean,
  lock_reason text,
  blocked_by uuid,
  completed_at timestamptz,
  available_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  with me as (
    select (select auth.uid()) as uid
  ),
  c as (
    select c.id, c.author_id, coalesce(c.sequential_unlock, false) as seq
      from public.courses c
     where c.id = p_course
       and (c.status = 'published'
            or c.author_id = (select uid from me)
            or (select public.is_platform_staff()))
  ),
  f as (
    select
      (select uid from me) as uid,
      ((select uid from me) is not null
        and ((select uid from me) = (select author_id from c)
             or coalesce((select public.has_platform_permission('learning.view')), false))) as open_all,
      (select e.enrolled_at from public.enrollments e
        where e.course_id = p_course and e.user_id = (select uid from me)) as enrolled_at,
      (select seq from c) as seq
  ),
  ls as (
    select m.id as module_id, m.title as module_title, m.position as module_position,
           l.id as lesson_id, l.title as lesson_title, l.position as lesson_position,
           l.type as lesson_type, l.duration_label,
           coalesce(l.is_preview, false) as is_preview,
           -- greatest() ignores nulls: no rule at all → null (no schedule).
           greatest(m.drip_at, l.drip_at,
                    (select enrolled_at from f) + make_interval(days => m.drip_days),
                    (select enrolled_at from f) + make_interval(days => l.drip_days)) as release_at,
           row_number() over (order by m.position, l.position) as ord
      from public.course_modules m
      join public.lessons l on l.module_id = m.id
     where m.course_id = (select id from c)
  ),
  prev as (
    select ls.*,
           max(case when not ls.is_preview then ls.ord end)
             over (order by ls.ord rows between unbounded preceding and 1 preceding) as prev_ord
      from ls
  ),
  st as (
    select p.*, pl.lesson_id as prev_id, pp.completed_at as prev_done
      from prev p
      left join ls pl on pl.ord = p.prev_ord
      left join public.lesson_progress pp
        on pp.lesson_id = pl.lesson_id and pp.user_id = (select uid from f)
  ),
  decided as (
    select st.*,
      case
        when st.is_preview then 'preview'
        when f.uid is null then 'not signed in'
        when f.open_all then 'open'
        when f.enrolled_at is null then 'not enrolled'
        when st.release_at is not null and st.release_at > now() then 'scheduled'
        when not f.seq then 'open'
        when st.prev_id is null then 'open'
        when st.prev_done is not null then 'open'
        else 'finish the previous lesson'
      end as reason
    from st cross join f
  )
  select d.module_id, d.module_title, d.module_position,
         d.lesson_id, d.lesson_title, d.lesson_position, d.lesson_type, d.duration_label,
         d.is_preview,
         d.reason in ('preview', 'open') as unlocked,
         d.reason as lock_reason,
         case when d.reason = 'finish the previous lesson' then d.prev_id end as blocked_by,
         lp.completed_at,
         case when d.is_preview then null else d.release_at end as available_at
    from decided d
    left join public.lesson_progress lp
      on lp.lesson_id = d.lesson_id and lp.user_id = (select uid from f)
   order by d.module_position, d.lesson_position;
$$;

revoke all on function public.course_curriculum(uuid) from public;
grant execute on function public.course_curriculum(uuid) to anon, authenticated;

-- ---------------------------------------------------------------- 8
create or replace function public.lesson_unlocked(p_lesson uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    -- Only about yourself. RLS always passes auth.uid(); a direct call about
    -- someone else learns nothing unless the caller runs learning.
    when p_user is distinct from (select auth.uid())
         and not coalesce((select public.has_platform_permission('learning.view')), false)
      then false
    else coalesce((select unlocked from public.lesson_access_state(p_lesson, p_user)), false)
  end;
$$;
-- Stays executable: RLS evaluates it with the querying role's privileges.
revoke all on function public.lesson_unlocked(uuid, uuid) from public;
grant execute on function public.lesson_unlocked(uuid, uuid) to anon, authenticated;

revoke all on function public.lesson_access_state(uuid, uuid) from public, anon, authenticated;
revoke all on function public.lesson_release_at(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- 9
create or replace function public.ensure_member_code(uid uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  existing text;
  candidate text;
begin
  -- Your own code only. No signed-in user = an internal caller (trigger,
  -- import, service role); anon cannot execute this at all.
  if (select auth.uid()) is not null
     and uid is distinct from (select auth.uid())
     and not coalesce(public.has_platform_permission('users.view'), false) then
    raise exception 'ensure_member_code: not your profile' using errcode = '42501';
  end if;

  select member_code into existing from public.profiles where id = uid;
  if existing is not null then return existing; end if;

  loop
    candidate := public.unik_alloc('profiles', 'member_code');
    begin
      update public.profiles set member_code = candidate where id = uid;
      return candidate;
    exception when unique_violation then
      null;
    end;
  end loop;
end;
$fn$;

create or replace function public.ensure_referral_code(uid uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  existing text;
  candidate text;
begin
  if (select auth.uid()) is not null
     and uid is distinct from (select auth.uid())
     and not coalesce(public.has_platform_permission('users.view'), false) then
    raise exception 'ensure_referral_code: not your profile' using errcode = '42501';
  end if;

  select code into existing from public.referral_codes where user_id = uid;
  if existing is not null then return existing; end if;

  loop
    candidate := public.unik_alloc('referral_codes', 'code');
    begin
      insert into public.referral_codes (user_id, code) values (uid, candidate);
      return candidate;
    exception when unique_violation then
      select code into existing from public.referral_codes where user_id = uid;
      if existing is not null then return existing; end if;
    end;
  end loop;
end;
$fn$;

revoke all on function public.ensure_member_code(uuid) from public, anon;
grant execute on function public.ensure_member_code(uuid) to authenticated;
revoke all on function public.ensure_referral_code(uuid) from public, anon;
grant execute on function public.ensure_referral_code(uuid) to authenticated;
revoke all on function public.unik_alloc(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------- 10
create or replace function public.is_reserved_handle(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select lower(btrim(coalesce(p, ''))) = any (array[
    'about','admin','administrator','api','app','auth','business','businesses',
    'channels','chat','clubs','communities','community','course','courses',
    'directory','event','events','explore','help','home','leaderboard','learning',
    'legal','login','logout','marketplace','me','messages','mod','moderator',
    'notifications','null','official','owner','post','posts','pricing','privacy',
    'product','products','profile','profiles','refer','root','search','settings',
    'signup','staff','support','system','terms','tickets','tracker','unikbiz',
    'uniklife','user','users','workspace','www','you'
  ]);
$$;

create or replace function public.trg_reject_reserved_handle()
returns trigger
language plpgsql
set search_path = ''
as $fn$
declare
  v text := case tg_table_name when 'profiles' then new.handle else new.slug end;
begin
  -- Staff can still hand out an official handle deliberately.
  if public.is_reserved_handle(v) and not coalesce(public.is_platform_staff(), false) then
    raise exception 'That name is reserved' using errcode = '23514';
  end if;
  return new;
end;
$fn$;

-- Two triggers per table: INSERT checks any new value; UPDATE fires only when
-- the value really changes. `update of handle` alone would fire on every save
-- that merely includes the column, and the one legacy row holding a reserved
-- handle could then never edit its profile.
drop trigger if exists reject_reserved_handle on public.profiles;
create trigger reject_reserved_handle
  before insert on public.profiles
  for each row when (new.handle is not null)
  execute function public.trg_reject_reserved_handle();
drop trigger if exists reject_reserved_handle_upd on public.profiles;
create trigger reject_reserved_handle_upd
  before update of handle on public.profiles
  for each row when (new.handle is distinct from old.handle and new.handle is not null)
  execute function public.trg_reject_reserved_handle();

drop trigger if exists reject_reserved_slug on public.businesses;
create trigger reject_reserved_slug
  before insert on public.businesses
  for each row when (new.slug is not null)
  execute function public.trg_reject_reserved_handle();
drop trigger if exists reject_reserved_slug_upd on public.businesses;
create trigger reject_reserved_slug_upd
  before update of slug on public.businesses
  for each row when (new.slug is distinct from old.slug and new.slug is not null)
  execute function public.trg_reject_reserved_handle();

-- ---------------------------------------------------------------- 5, 6
select cron.unschedule(jobid) from cron.job where jobname = 'purge-old-notifications';
select cron.schedule(
  'purge-old-notifications', '17 3 * * *',
  $$delete from public.notifications where created_at < now() - interval '15 days'$$
);

do $$
begin
  if exists (select 1 from pg_publication_tables
              where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'domain_events') then
    alter publication supabase_realtime drop table public.domain_events;
  end if;
end $$;

commit;
