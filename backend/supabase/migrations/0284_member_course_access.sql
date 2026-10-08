-- 0284 — direct per-member course access ("Give access now" in Login as → Edit → Learning).
--
-- THE RULE (0282, extended)
--
--     access = (level AND membership AND batch)
--              OR (member of a selected special programme, within valid-till)
--              OR (an unexpired course_access_grants row for this member and course)   <- NEW
--     staff and the course author always pass.
--
--   An EXPIRED grant keeps the course visible (to be told access ended) and blocks it with the
--   new reason 'grant_expired'.
--
-- WHERE THE GRANT IS CHECKED
--   course_audience_visible(...) and course_audience_visible_for(...) take only the course's
--   audience arrays (no course id), so they cannot see a per-course grant, and their signatures
--   must not change. Instead course_grant_visible(course) (bound to auth.uid()) is OR-ed in
--   wherever they are used for the caller: p_course_read, course_curriculum, purchasable_catalog,
--   ai_platform_search, course_restricted_stub; admin_view_as_member does the same for p_user.
--   course_audience_block(course, user), the one decision behind enrolment, checkout and
--   lesson_access_state, checks the grant itself. lesson_access_state, course_curriculum and the
--   enrolment trigger learn the new reason. Every replaced function keeps its exact signature and
--   return type; bodies are 0282's / 0283's with the marked additions only.
--
-- Idempotent: if not exists, create or replace, drop policy if exists. No transaction control.

-- 1. table ---------------------------------------------------------------------------------
create table if not exists public.course_access_grants (
  course_id   uuid not null references public.courses(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  valid_until timestamptz,
  granted_by  uuid references auth.users(id) on delete set null,
  reason      text check (reason is null or length(reason) <= 500),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint course_access_grants_uk unique (course_id, user_id)
);
create index if not exists idx_course_access_grants_user on public.course_access_grants (user_id);

alter table public.course_access_grants enable row level security;
-- Supabase's default privileges give anon/authenticated ALL on every new table: revoke first.
revoke all on public.course_access_grants from public, anon, authenticated;
grant select on public.course_access_grants to authenticated;

drop policy if exists p_course_access_grants_read on public.course_access_grants;
create policy p_course_access_grants_read on public.course_access_grants for select to authenticated using (
  user_id = (select auth.uid())
  or (select public.has_platform_permission('users.read'))
  or (select public.has_platform_permission('learning.view'))
);
-- No insert/update/delete policy and no write grant: writes go through the RPCs below only.

comment on table public.course_access_grants is
  'Direct per-member course access (0284). An unexpired row ORs into the 0282 rule; an expired row keeps the course visible and blocks it as grant_expired. Written only by admin_grant_course_access / admin_revoke_course_access.';

-- 2. helpers -------------------------------------------------------------------------------
/* 'active' | 'expired' | null for one member and course. Definer-internal (arbitrary user). */
create or replace function public.course_grant_state(p_course uuid, p_user uuid)
returns text
language sql stable security definer set search_path = public as $$
  select case when p_user is null then null
              when g.valid_until is null or g.valid_until >= now() then 'active'
              else 'expired' end
    from public.course_access_grants g
   where g.course_id = p_course and g.user_id = p_user;
$$;
revoke all on function public.course_grant_state(uuid, uuid) from public, anon, authenticated;
grant execute on function public.course_grant_state(uuid, uuid) to service_role;

/* May the CALLER see this course because of a grant (any date)? Bound to auth.uid(); used in RLS. */
create or replace function public.course_grant_visible(p_course uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.course_access_grants g
                  where g.course_id = p_course and g.user_id = (select auth.uid()));
$$;
revoke all on function public.course_grant_visible(uuid) from public;
grant execute on function public.course_grant_visible(uuid) to anon, authenticated, service_role;

-- 3. course_audience_block: 0282 body + the direct grant (signature unchanged) ----------
-- 4. the one decision: why can't this user have this course? ----------------------------
/* 0284: + 'grant_expired'. null = allowed. 'group' | 'group_expired' | 'none' | 'level' | 'tier' | 'batch'.
   'none' = a rule is set to "No one" and the user is not in a programme.
   'group' is returned instead of a left-hand reason when the course is programme-only
   (some rule is "No one"), so the member hears "not in this programme". */
create or replace function public.course_audience_block(p_course uuid, p_user uuid)
returns text
language plpgsql stable security definer set search_path = public as $$
declare
  c public.courses%rowtype;
  v_tier  text;
  v_batch uuid;
  v_g     text;
  v_left  text;
  v_grant text;
begin
  select * into c from public.courses where id = p_course;
  if not found then return 'missing'; end if;

  -- right-hand side: an unexpired member of an active listed programme always passes
  v_g := case when coalesce(cardinality(c.audience_groups), 0) > 0
              then public.access_group_block(c.audience_groups, p_user) end;
  if coalesce(cardinality(c.audience_groups), 0) > 0 and v_g is null then return null; end if;

  -- 0284: a direct per-member grant passes; an expired one is remembered for the reason
  v_grant := public.course_grant_state(p_course, p_user);
  if v_grant = 'active' then return null; end if;

  -- left-hand side
  if coalesce(cardinality(c.audience_none), 0) > 0 then
    v_left := 'none';
  elsif not public.audience_allows(c.audience_all, c.audience_levels, p_user) then
    v_left := 'level';
  else
    if p_user is not null then
      select coalesce(m.membership_tier, 'general'), m.batch_id into v_tier, v_batch
        from public.member_memberships m where m.user_id = p_user;
    end if;
    if coalesce(cardinality(c.audience_tiers), 0) > 0
       and (p_user is null or not coalesce(v_tier, 'general') = any (c.audience_tiers)) then
      v_left := 'tier';
    elsif coalesce(cardinality(c.audience_batches), 0) > 0
       and (p_user is null or v_batch is null or not v_batch = any (c.audience_batches)) then
      v_left := 'batch';
    end if;
  end if;

  if v_left is null then return null; end if;
  if v_grant = 'expired' then return 'grant_expired'; end if;
  if v_g = 'group_expired' then return 'group_expired'; end if;
  if v_left = 'none' and coalesce(cardinality(c.audience_groups), 0) > 0 then return 'group'; end if;
  return v_left;
end;
$$;

-- 4. enrolment trigger: 0282 body + the 'grant_expired' message --------------------------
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
  elsif v_block = 'grant_expired' then
    raise exception 'Your access to this course has ended. Contact the team to renew it.'
      using errcode = '42501', hint = 'grant_expired',
            detail = '{"feature":"lms.course","reason":"grant_expired"}';
  elsif v_block = 'none' then
    raise exception 'This course is only open to selected members'
      using errcode = '42501', hint = 'restricted',
            detail = '{"feature":"lms.course","reason":"restricted"}';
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

-- 5. courses read policy: + direct grant -------------------------------------------------
drop policy if exists p_course_read on public.courses;
create policy p_course_read on public.courses for select
  using (
    ((status = 'published')
      and (not public.course_is_exclusive(audience_tiers, audience_batches, audience_groups, audience_none)
           or public.course_audience_visible(audience_tiers, audience_batches, audience_groups, audience_none)
           or public.course_grant_visible(id)))
    or (author_id = (select auth.uid()))
    or (select public.is_platform_staff())
  );

-- 6. lesson_access_state: 0282 body + 'grant_expired' (signature unchanged) -------------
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
  v_exclusive   boolean;
  v_cblock      text;
begin
  select c.id, c.author_id, coalesce(c.sequential_unlock, false),
         coalesce(c.chapter_sequential, false), coalesce(l.is_preview, false),
         m.position, m.id,
         public.course_is_exclusive(c.audience_tiers, c.audience_batches, c.audience_groups, c.audience_none)
    into v_course, v_author, v_sequential, v_chapter_seq, v_is_preview, v_mod_pos, v_mod_id, v_exclusive
    from public.lessons l
    join public.course_modules m on m.id = l.module_id
    join public.courses c        on c.id = m.course_id
   where l.id = p_lesson;

  if v_course is null then
    return query select false, 'no such lesson', null::uuid;
    return;
  end if;

  -- Exclusive course: programme / membership / batch / "No one". Author and staff pass.
  -- `is true` everywhere: a null author must not turn the bypass into NULL.
  if v_exclusive
     and not coalesce(p_user is not null
              and ((p_user = v_author) is true
                   or ((p_user = (select auth.uid())) is true and public.has_platform_permission('learning.view') is true)), false) then
    v_cblock := public.course_audience_block(v_course, p_user);
    if v_cblock = 'group_expired' then
      return query select false, 'group access expired', null::uuid;
      return;
    elsif v_cblock = 'grant_expired' then
      return query select false, 'access expired', null::uuid;
      return;
    elsif v_cblock in ('group', 'none') then
      return query select false, 'not in group', null::uuid;
      return;
    elsif v_cblock = 'tier' then
      return query select false, 'not in membership', null::uuid;
      return;
    elsif v_cblock = 'batch' then
      return query select false, 'not in batch', null::uuid;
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

-- 7. course_curriculum: + direct grant ---------------------------------------------------
create or replace function public.course_curriculum(p_course uuid)
 returns table(module_id uuid, module_title text, module_position integer, lesson_id uuid, lesson_title text, lesson_position integer, lesson_type text, duration_label text, is_preview boolean, unlocked boolean, lock_reason text, blocked_by uuid, completed_at timestamp with time zone, available_at timestamp with time zone)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  with me as (
    select (select auth.uid()) as uid
  ),
  c as (
    select c.id, c.author_id, coalesce(c.sequential_unlock, false) as seq,
           coalesce(c.chapter_sequential, false) as chap,
           (c.release_mode = 'cohort' and c.cohort_start_at is not null) as cohort,
           c.cohort_start_at,
           public.course_is_exclusive(c.audience_tiers, c.audience_batches, c.audience_groups, c.audience_none) as excl
      from public.courses c
     where c.id = p_course
       and ((c.status = 'published'
             and (not public.course_is_exclusive(c.audience_tiers, c.audience_batches, c.audience_groups, c.audience_none)
                  or public.course_audience_visible(c.audience_tiers, c.audience_batches, c.audience_groups, c.audience_none)
                  or public.course_grant_visible(c.id)))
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
      (select seq from c) as seq,
      coalesce((select chap from c), false) as chap,
      coalesce((select cohort from c), false) as cohort,
      (select cohort_start_at from c) as cohort_start_at,
      case when coalesce((select excl from c), false)
           then public.course_audience_block(p_course, (select uid from me)) end as cblock
  ),
  b as (
    select case when f.cohort then f.cohort_start_at else f.enrolled_at end as base,
           case when f.cohort then f.cohort_start_at end as floor_at
      from f
  ),
  ls as (
    select m.id as module_id, m.title as module_title, m.position as module_position,
           l.id as lesson_id, l.title as lesson_title, l.position as lesson_position,
           l.type as lesson_type, l.duration_label,
           coalesce(l.is_preview, false) as is_preview,
           greatest(m.drip_at, l.drip_at,
                    (select base from b) + make_interval(days => m.drip_days),
                    (select base from b) + make_interval(days => l.drip_days),
                    (select floor_at from b)) as release_at,
           row_number() over (order by m.position, l.position) as ord,
           dense_rank() over (order by m.position, m.id) as mod_rank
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
  mi as (
    select ls.mod_rank,
           (array_agg(ls.lesson_id order by ls.lesson_position, ls.lesson_id)
              filter (where not ls.is_preview and mp.completed_at is null))[1] as first_open
      from ls
      left join public.lesson_progress mp
        on mp.lesson_id = ls.lesson_id and mp.user_id = (select uid from f)
     group by ls.mod_rank
  ),
  st as (
    select p.*, pl.lesson_id as prev_id, pp.completed_at as prev_done,
           pm.first_open as chap_block
      from prev p
      left join ls pl on pl.ord = p.prev_ord
      left join public.lesson_progress pp
        on pp.lesson_id = pl.lesson_id and pp.user_id = (select uid from f)
      left join mi pm on pm.mod_rank = p.mod_rank - 1
  ),
  decided as (
    select st.*,
      case
        when not f.open_all and f.cblock = 'group_expired' then 'group access expired'
        when not f.open_all and f.cblock = 'grant_expired' then 'access expired'
        when not f.open_all and f.cblock in ('group', 'none') then 'not in group'
        when not f.open_all and f.cblock = 'tier' then 'not in membership'
        when not f.open_all and f.cblock = 'batch' then 'not in batch'
        when st.is_preview then 'preview'
        when f.uid is null then 'not signed in'
        when f.open_all then 'open'
        when f.enrolled_at is null then 'not enrolled'
        when st.release_at is not null and st.release_at > now() then 'scheduled'
        when f.seq and st.prev_id is not null and st.prev_done is null
          then 'finish the previous lesson'
        when f.chap and st.chap_block is not null then 'finish the previous chapter'
        else 'open'
      end as reason
    from st cross join f
  )
  select d.module_id, d.module_title, d.module_position,
         d.lesson_id, d.lesson_title, d.lesson_position, d.lesson_type, d.duration_label,
         d.is_preview,
         d.reason in ('preview', 'open') as unlocked,
         d.reason as lock_reason,
         case when d.reason = 'finish the previous lesson' then d.prev_id
              when d.reason = 'finish the previous chapter' then d.chap_block end as blocked_by,
         lp.completed_at,
         case when d.is_preview then null else d.release_at end as available_at
    from decided d
    left join public.lesson_progress lp
      on lp.lesson_id = d.lesson_id and lp.user_id = (select uid from f)
   order by d.module_position, d.lesson_position;
$function$;

-- 8. purchasable_catalog: + direct grant -------------------------------------------------
create or replace function public.purchasable_catalog()
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select jsonb_build_object(
    'levels', coalesce((
      select jsonb_agg(jsonb_build_object(
               'level', o.level, 'offer_id', o.id, 'price_inr', o.price_inr,
               'title', o.title, 'active', o.active)
             order by array_position(array['boss','ubm','msgb','sip','vkm'], o.level))
        from public.affiliate_offers o
       where o.kind = 'membership' and o.level is not null
         and o.active = true and o.price_inr > 0
    ), '[]'::jsonb),
    'courses', coalesce((
      select jsonb_agg(jsonb_build_object(
               'course_id', o.course_id, 'offer_id', o.id, 'price_inr', o.price_inr,
               'title', coalesce(c.title, o.title))
             order by o.sort_order, c.title)
        from public.affiliate_offers o
        join public.courses c on c.id = o.course_id
       where o.kind = 'course' and o.active = true and o.price_inr > 0
         and (not public.course_is_exclusive(c.audience_tiers, c.audience_batches, c.audience_groups, c.audience_none)
              or public.course_audience_visible(c.audience_tiers, c.audience_batches, c.audience_groups, c.audience_none)
              or public.course_grant_visible(c.id)
              or (select public.is_platform_staff()))
    ), '[]'::jsonb)
  );
$function$;

-- 9. ai_platform_search: + direct grant --------------------------------------------------
CREATE OR REPLACE FUNCTION public.ai_platform_search(p_query text, p_limit integer DEFAULT 6)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 6), 12));
  v_words text[];
  v_terms text[];
  v_pattern text;
  v_out jsonb;
begin
  /* Short words are noise with a handful of exceptions — and the exceptions
     are exactly the ones this audience types. */
  select array_agg(w)
    into v_words
  from (
    select distinct lower(btrim(w)) as w
    from unnest(regexp_split_to_array(coalesce(p_query, ''), '[^A-Za-z0-9&]+')) as w
    where (
        length(btrim(w)) > 3
        or lower(btrim(w)) in ('it','ai','erp','crm','cnc','gst','b2b','b2c','msme','pcb','led','api','sez','iso')
      )
      and lower(btrim(w)) not in (
        'what','which','where','when','show','list','give','tell','from','they','them','their',
        'about','have','with','that','this','than','your','yours','mine','please','need','want',
        'find','some','more','most','best','good','near','around','details','detail','info',
        'information','business','businesses','owner','owners','category','categories','platform',
        'there','here','anyone','someone','looking','available','company','companies'
      )
  ) t;

  if v_words is null or array_length(v_words, 1) is null then
    return jsonb_build_object('query', p_query, 'terms', '[]'::jsonb);
  end if;

  -- Expand each word through the synonym table, then flatten to one pattern.
  select array_agg(distinct s)
    into v_terms
  from unnest(v_words) w, unnest(public.ai_search_synonyms(w)) s
  where length(s) > 1;

  v_pattern := '(' || array_to_string(v_terms, '|') || ')';

  select jsonb_strip_nulls(jsonb_build_object(
    'query', p_query,
    'terms', to_jsonb(v_words),
    'matched_on', to_jsonb(v_terms),

    'businesses', coalesce((
      select jsonb_agg(to_jsonb(x))
      from (
        select b.name, b.slug, b.category, b.industry, b.city, b.district,
               b.verified, b.gst, b.msme, b.exporter,
               b.follower_count,
               p.name   as owner_name,
               p.handle as owner_handle,
               p.role   as owner_role
        from public.businesses b
        left join public.profiles p on p.id = b.owner_id
        where b.deleted_at is null
          and coalesce(b.published, true)
          and (
            lower(coalesce(b.name, ''))     ~ v_pattern or
            lower(coalesce(b.category, '')) ~ v_pattern or
            lower(coalesce(b.industry, '')) ~ v_pattern or
            lower(coalesce(b.blurb, ''))    ~ v_pattern or
            lower(coalesce(b.city, ''))     ~ v_pattern or
            lower(coalesce(b.district, '')) ~ v_pattern
          )
        order by b.verified desc, b.name
        limit v_limit
      ) x), '[]'::jsonb),



    'events', coalesce((
      select jsonb_agg(to_jsonb(x))
      from (
        select e.title, e.slug, e.city, e.mode, e.starts_at, e.category,
               e.host_name, e.attendee_count
        from public.events e
        where e.deleted_at is null
          and coalesce(e.admin_status, 'approved') <> 'rejected'
          and (e.starts_at is null or e.starts_at > now())
          and (
            lower(coalesce(e.title, ''))    ~ v_pattern or
            lower(coalesce(e.category, '')) ~ v_pattern or
            lower(coalesce(e.city, ''))     ~ v_pattern
          )
        order by e.starts_at nulls last
        limit v_limit
      ) x), '[]'::jsonb),

    'courses', coalesce((
      select jsonb_agg(to_jsonb(x))
      from (
        select c.title, c.slug, c.category, c.level, c.duration,
               c.is_free, c.price, c.mentor_name
        from public.courses c
        where c.deleted_at is null
          and coalesce(c.status, 'published') = 'published'
          and (not public.course_is_exclusive(c.audience_tiers, c.audience_batches, c.audience_groups, c.audience_none)
               or public.course_audience_visible(c.audience_tiers, c.audience_batches, c.audience_groups, c.audience_none)
               or public.course_grant_visible(c.id))
          and (
            lower(coalesce(c.title, ''))       ~ v_pattern or
            lower(coalesce(c.category, ''))    ~ v_pattern or
            lower(coalesce(c.description, '')) ~ v_pattern
          )
        order by c.title
        limit v_limit
      ) x), '[]'::jsonb),

    'communities', coalesce((
      select jsonb_agg(to_jsonb(x))
      from (
        select cm.name, cm.slug, cm.state, cm.district, cm.member_count, cm.verified
        from public.communities cm
        where cm.deleted_at is null
          and (
            lower(coalesce(cm.name, ''))     ~ v_pattern or
            lower(coalesce(cm.category, '')) ~ v_pattern or
            lower(coalesce(cm.district, '')) ~ v_pattern or
            lower(coalesce(cm.state, ''))    ~ v_pattern
          )
        order by cm.member_count desc nulls last, cm.name
        limit v_limit
      ) x), '[]'::jsonb)
  ))
  into v_out;

  return v_out;
end;
$function$;

-- 10. course_restricted_stub: a granted member is not 'restricted' -----------------------
create or replace function public.course_restricted_stub(p_slug text)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('title', c.title, 'restricted', true)
    from public.courses c
   where c.slug = p_slug
     and c.status = 'published'
     and c.deleted_at is null
     and public.course_is_exclusive(c.audience_tiers, c.audience_batches, c.audience_groups, c.audience_none)
     and not public.course_audience_visible(c.audience_tiers, c.audience_batches, c.audience_groups, c.audience_none)
     and not public.course_grant_visible(c.id)
     and not coalesce((select public.is_platform_staff()), false)
     and c.author_id is distinct from (select auth.uid())
   limit 1;
$$;

-- 11. admin_view_as_member (0283) + direct grants -----------------------------------------
create or replace function public.admin_view_as_member(p_user uuid, p_course uuid default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_caller  uuid := auth.uid();
  v_prof    public.profiles%rowtype;
  v_mm      public.member_memberships%rowtype;
  v_expired boolean;
  v_out     jsonb;
begin
  if v_caller is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if not coalesce(public.has_platform_permission('users.view_as'), false) then
    raise exception 'Not allowed: users.view_as is required' using errcode = '42501';
  end if;
  if p_user is null then
    raise exception 'Member id is required' using errcode = '22023';
  end if;

  select * into v_prof from public.profiles where id = p_user;
  if not found then
    raise exception 'No such member' using errcode = 'P0002';
  end if;

  perform public.write_audit_log(
    p_action       => 'users.view_as',
    p_subject_type => 'user',
    p_subject_id   => p_user::text,
    p_meta         => jsonb_build_object('member_name', v_prof.name, 'course_id', p_course, 'read_only', true)
  );

  select * into v_mm from public.member_memberships where user_id = p_user;
  v_expired := public.lms_access_expired(p_user);

  with prof as (select to_jsonb(v_prof) as j),
  biz as (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', b.id, 'name', b.name, 'slug', b.slug, 'city', b.city, 'category', b.category,
             'logo_url', to_jsonb(b) -> 'logo_url', 'gst', to_jsonb(b) -> 'gst',
             'verified', to_jsonb(b) -> 'verified')
           order by b.created_at), '[]'::jsonb) as j
      from public.businesses b
     where b.owner_id = p_user and (to_jsonb(b) ->> 'deleted_at') is null
  ),
  progs as (
    select coalesce(jsonb_agg(jsonb_build_object(
             'group_id', g.id, 'name', g.name, 'valid_until', m.valid_until,
             'active', g.active, 'expired', coalesce(m.valid_until < now(), false))
           order by g.name), '[]'::jsonb) as j
      from public.access_group_members m
      join public.access_groups g on g.id = m.group_id
     where m.user_id = p_user
  ),
  evs as (
    select coalesce(jsonb_agg(jsonb_build_object(
             'order_id', o.id, 'state', o.state, 'quantity', o.quantity,
             'event_id', e.id, 'title', e.title, 'slug', e.slug, 'starts_at', e.starts_at,
             'city', e.city, 'mode', e.mode, 'cover_url', e.cover_url)
           order by e.starts_at desc nulls last), '[]'::jsonb) as j
      from (select * from public.event_orders where user_id = p_user order by created_at desc limit 100) o
      join public.events e on e.id = o.event_id
  ),
  cs as (
    select c.*,
           public.course_audience_visible_for(p_user, c.audience_tiers, c.audience_batches, c.audience_groups, c.audience_none) as v_visible,
           public.course_audience_block(c.id, p_user) as v_block,
           (select e.enrolled_at from public.enrollments e where e.course_id = c.id and e.user_id = p_user) as v_enrolled_at,
           public.access_group_block(c.audience_groups, p_user) as v_gblock,
           public.course_grant_state(c.id, p_user) as v_grant,
           (select g.valid_until from public.course_access_grants g where g.course_id = c.id and g.user_id = p_user) as v_grant_until,
           (select g.reason from public.course_access_grants g where g.course_id = c.id and g.user_id = p_user) as v_grant_reason
      from public.courses c
     where (p_course is null and c.status = 'published' and c.deleted_at is null)
        or c.id = p_course
  ),
  lst as (
    select cs.id as course_id, l.id as lesson_id, l.title as lesson_title, m.title as module_title,
           m.position as module_position, l.position as lesson_position,
           coalesce(l.is_preview, false) as is_preview,
           st.unlocked, st.reason, lp.completed_at
      from cs
      join public.course_modules m on m.course_id = cs.id
      join public.lessons l on l.module_id = m.id
      cross join lateral public.lesson_access_state(l.id, p_user) st
      left join public.lesson_progress lp on lp.lesson_id = l.id and lp.user_id = p_user
  ),
  agg as (
    select course_id,
           count(*)::int as total,
           count(*) filter (where completed_at is not null)::int as done,
           count(*) filter (where unlocked)::int as unlocked,
           case when p_course is not null then
             jsonb_agg(jsonb_build_object(
               'lesson_id', lesson_id, 'title', lesson_title, 'module_title', module_title,
               'module_position', module_position, 'position', lesson_position,
               'is_preview', is_preview, 'unlocked', unlocked, 'reason', reason,
               'completed_at', completed_at)
               order by module_position, lesson_position)
           end as lessons
      from lst group by course_id
  ),
  rsn as (
    select course_id, jsonb_object_agg(reason, n) as reasons
      from (select course_id, coalesce(reason, 'unknown') as reason, count(*) as n
              from lst group by 1, 2) x
     group by course_id
  ),
  crow as (
    select cs.*,
           coalesce(a.total, 0) as total, coalesce(a.done, 0) as done,
           coalesce(a.unlocked, 0) as unlocked,
           coalesce(r.reasons, '{}'::jsonb) as reasons,
           coalesce(a.lessons, case when p_course is not null then '[]'::jsonb end) as lessons
      from cs
      left join agg a on a.course_id = cs.id
      left join rsn r on r.course_id = cs.id
  ),
  courses_j as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'course', to_jsonb(r) - array['v_visible','v_block','v_enrolled_at','v_gblock','v_grant','v_grant_until','v_grant_reason','total','done','unlocked','reasons','lessons'],
      -- Exactly the courses RLS rule (0282 p_course_read) for this member: an enrolled member who
      -- no longer matches is hidden in the app too, so the preview says so.
      'visible', (r.status = 'published' and (r.v_visible or r.v_grant is not null)) or (r.author_id = p_user) is true,
      'direct_grant', case when r.v_grant is null then null else jsonb_build_object(
         'state', r.v_grant, 'valid_until', r.v_grant_until, 'reason', r.v_grant_reason) end,
      'block', case when r.v_block is null and v_expired then 'access_expired' else r.v_block end,
      'enrolled', r.v_enrolled_at is not null,
      'enrolled_at', r.v_enrolled_at,
      'can_enrol', r.v_enrolled_at is null and r.v_block is null and not v_expired,
      'lessons_total', r.total,
      'lessons_done', r.done,
      'lessons_unlocked', r.unlocked,
      'progress_pct', case when r.total > 0 then round(100.0 * r.done / r.total)::int else 0 end,
      'lock_reasons', r.reasons,
      'lessons', r.lessons,
      'access_source', case
         when coalesce(cardinality(r.audience_groups), 0) > 0 and r.v_gblock is null then jsonb_build_array('programme')
         when r.v_grant = 'active' then jsonb_build_array('direct')
         when r.v_block is null then
           (select coalesce(jsonb_agg(x), '[]'::jsonb) from unnest(array_remove(array[
              'level',
              case when coalesce(cardinality(r.audience_tiers), 0) > 0 then 'membership' end,
              case when coalesce(cardinality(r.audience_batches), 0) > 0 then 'batch' end
            ], null)) x)
         else '[]'::jsonb end,
      'valid_until', case
         when coalesce(cardinality(r.audience_groups), 0) > 0 and r.v_gblock is null then
           (select case when bool_or(m.valid_until is null) then null else max(m.valid_until) end
              from public.access_group_members m
              join public.access_groups g on g.id = m.group_id and g.active
             where m.user_id = p_user and m.group_id = any (r.audience_groups)
               and (m.valid_until is null or m.valid_until >= now()))
         when r.v_grant = 'active' then r.v_grant_until
         when r.v_block is null then v_mm.lms_valid_until
         end)
      order by r.title), '[]'::jsonb) as j
      from crow r
  )
  select jsonb_build_object(
    'read_only', true,
    'viewed_at', now(),
    'member', jsonb_build_object(
      'id', v_prof.id,
      'name', v_prof.name,
      'handle', v_prof.handle,
      'role', v_prof.role,
      'company', v_prof.company,
      'city', v_prof.city,
      'bio', v_prof.bio,
      'avatar_url', v_prof.avatar_url,
      'cover_url', v_prof.cover_url,
      'verified', v_prof.verified,
      'trust_score', v_prof.trust_score,
      'trust_level', v_prof.trust_level,
      'available_for_work', v_prof.available_for_work,
      'website', v_prof.website,
      'languages', to_jsonb(v_prof.languages),
      'headline', (select j from prof) -> 'headline',
      'skills', (select j from prof) -> 'skills',
      'uniklife_enrolled', (select j from prof) -> 'uniklife_enrolled',
      'created_at', v_prof.created_at,
      'is_staff', exists (select 1 from public.platform_staff s where s.user_id = p_user and s.status = 'active')
    ),
    'access', jsonb_build_object(
      'level', public.member_level(p_user),
      'membership_tier', coalesce(v_mm.membership_tier, 'general'),
      'membership_name', (select t.name from public.membership_tiers t where t.key = coalesce(v_mm.membership_tier, 'general')),
      'batch', (select jsonb_build_object('id', b.id, 'code', b.code, 'name', b.name,
                                          'starts_on', b.starts_on, 'ends_on', b.ends_on, 'active', b.active)
                  from public.member_batches b where b.id = v_mm.batch_id),
      'lms_valid_until', v_mm.lms_valid_until,
      'validity_source', v_mm.validity_source,
      'lms_access_expired', v_expired,
      'programmes', (select j from progs)
    ),
    'businesses', (select j from biz),
    'events', (select j from evs),
    'courses', (select j from courses_j)
  ) into v_out;

  return v_out;
end;
$$;

-- 12. staff writes -------------------------------------------------------------------------
create or replace function public.admin_grant_course_access(
  p_user uuid, p_course uuid, p_valid_until timestamptz default null,
  p_reason text default null, p_enrol boolean default true)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_old      public.course_access_grants%rowtype;
  v_title    text;
  v_enrolled boolean := false;
  v_reason   text := left(nullif(btrim(coalesce(p_reason, '')), ''), 500);
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if not (coalesce(public.has_platform_permission('users.edit_as'), false)
          or coalesce(public.has_platform_permission('learning.write'), false)) then
    raise exception 'Not allowed: users.edit_as or learning.write is required' using errcode = '42501';
  end if;
  if p_user is null or not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'No such member' using errcode = 'P0002';
  end if;
  select title into v_title from public.courses where id = p_course;
  if not found then
    raise exception 'No such course' using errcode = 'P0002';
  end if;
  if p_valid_until is not null and p_valid_until < now() then
    raise exception 'The end date is in the past' using errcode = '22023';
  end if;

  select * into v_old from public.course_access_grants where course_id = p_course and user_id = p_user;

  insert into public.course_access_grants (course_id, user_id, valid_until, granted_by, reason)
  values (p_course, p_user, p_valid_until, auth.uid(), v_reason)
  on conflict (course_id, user_id) do update
    set valid_until = excluded.valid_until, granted_by = excluded.granted_by,
        reason = coalesce(excluded.reason, course_access_grants.reason), updated_at = now();

  -- After the grant, so the enrolment trigger's course_audience_block already passes.
  if p_enrol then
    insert into public.enrollments (course_id, user_id) values (p_course, p_user)
    on conflict (course_id, user_id) do nothing;
    v_enrolled := true;
  end if;

  perform public.write_audit_log(
    p_action       => 'course_access.granted',
    p_subject_type => 'user',
    p_subject_id   => p_user::text,
    p_meta         => jsonb_build_object('course_id', p_course, 'course_title', v_title, 'enrolled', v_enrolled),
    p_old_value    => case when v_old.course_id is null then null
                           else jsonb_build_object('valid_until', v_old.valid_until, 'reason', v_old.reason) end,
    p_new_value    => jsonb_build_object('valid_until', p_valid_until, 'reason', v_reason),
    p_reason       => v_reason
  );
  return jsonb_build_object('ok', true, 'valid_until', p_valid_until, 'enrolled', v_enrolled);
end;
$$;

/* Removes the grant only. An enrolment stays, but without the grant the 0282 rule decides again,
   so a member who does not otherwise match loses the lessons at once. */
create or replace function public.admin_revoke_course_access(p_user uuid, p_course uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_old public.course_access_grants%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if not (coalesce(public.has_platform_permission('users.edit_as'), false)
          or coalesce(public.has_platform_permission('learning.write'), false)) then
    raise exception 'Not allowed: users.edit_as or learning.write is required' using errcode = '42501';
  end if;
  delete from public.course_access_grants where course_id = p_course and user_id = p_user
  returning * into v_old;
  if v_old.course_id is null then
    return jsonb_build_object('ok', true, 'removed', false);
  end if;
  perform public.write_audit_log(
    p_action       => 'course_access.revoked',
    p_subject_type => 'user',
    p_subject_id   => p_user::text,
    p_meta         => jsonb_build_object('course_id', p_course,
                        'course_title', (select title from public.courses where id = p_course)),
    p_old_value    => jsonb_build_object('valid_until', v_old.valid_until, 'reason', v_old.reason),
    p_new_value    => null
  );
  return jsonb_build_object('ok', true, 'removed', true);
end;
$$;

revoke all on function public.admin_grant_course_access(uuid, uuid, timestamptz, text, boolean) from public, anon;
revoke all on function public.admin_revoke_course_access(uuid, uuid) from public, anon;
grant execute on function public.admin_grant_course_access(uuid, uuid, timestamptz, text, boolean) to authenticated, service_role;
grant execute on function public.admin_revoke_course_access(uuid, uuid) to authenticated, service_role;
