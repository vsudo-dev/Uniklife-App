-- 0282 — exclusive course access: an explicit "No one" for each rule, and special
--         programmes as an explicit GRANT.
--
-- THE RULE (one formula, enforced here; web + mobile mirror it)
--
--     access = (level rule AND membership rule AND batch rule)
--              OR (member of a selected special programme, within their valid-till)
--     staff and the course author always pass.
--
--   • courses.audience_none text[]  NEW. Explicit "No one" per rule: any of 'level', 'tier',
--     'batch'. A rule listed here grants access to NOBODY, so the left-hand side is false and the
--     course is reachable only through a special programme (or staff). Empty (the default) keeps
--     every existing course exactly as it was: empty audience_tiers / audience_batches still mean
--     "all memberships" / "all batches"; we do not overload them.
--   • audience_groups (0280) changes from a narrowing AND to a granting OR. No live course had a
--     programme when this was written, so nothing existing changes meaning. The admin editor
--     switches "Who can enrol" to "No one" when a programme is first picked on an open course,
--     so "special programme only" is the one-click outcome.
--
-- WHAT WAS LEAKING (fixed below)
--   1. p_course_read only hid courses with a programme. A course limited to a batch or a
--      membership was LISTED to everyone (catalogue, search, feed rails, detail page).
--   2. lesson_access_state checked only programmes. An enrolled member who no longer matched the
--      batch/membership kept watching; free previews of batch/membership courses were open to all.
--   3. p_les_read's free-preview shortcut only skipped programme courses (module_is_special).
--   4. course_curriculum (definer) returned the curriculum + 'open' lock states for any published
--      course, regardless of programme / batch / membership.
--   5. purchasable_catalog (definer, anon-callable) listed every priced course, restricted or not.
--   6. ai_platform_search (definer) returned restricted courses in search results.
--   Enrolment (tg_enrollment_level_gate) and checkout (request_purchase / enrol_create_request,
--   0281) already call course_audience_block, so they inherit the new rule with no change.
--
-- ALREADY-ENROLLED MEMBERS keep lesson access only while they still match the programme / batch /
-- membership / "No one" rules (same as the 0276 validity model). The LEVEL rule is deliberately
-- NOT re-checked for lessons once enrolled (members move up the ladder; exact-level courses would
-- otherwise lock people who were promoted) — unchanged from today.
--
-- VISIBILITY vs ENROL: a member who fails only the level rule still SEES the course (the course
-- page sells the next level, 0281). Failing membership / batch / "No one" hides it. An expired
-- programme member still sees it to be told access ended (0280 behaviour).
--
-- Idempotent: add column if not exists, create or replace, drop policy if exists. Signatures and
-- return types of every replaced function are unchanged.

-- 1. column ---------------------------------------------------------------------------
alter table public.courses
  add column if not exists audience_none text[] not null default '{}';

alter table public.courses drop constraint if exists courses_audience_none_chk;
alter table public.courses add constraint courses_audience_none_chk
  check (audience_none <@ array['level', 'tier', 'batch']::text[]);

comment on column public.courses.audience_none is
  'Explicit "No one" per rule (level / tier / batch). A listed rule grants access to nobody, so only special-programme members (audience_groups) and staff reach the course. Empty = rules behave as their own columns say.';

-- 2. is a course restricted beyond the level rule? (shape only, no caller) -----------
create or replace function public.course_is_exclusive(p_tiers text[], p_batches uuid[], p_groups uuid[], p_none text[])
returns boolean
language sql immutable set search_path = public as $$
  select coalesce(cardinality(p_tiers), 0) > 0
      or coalesce(cardinality(p_batches), 0) > 0
      or coalesce(cardinality(p_groups), 0) > 0
      or coalesce(cardinality(p_none), 0) > 0;
$$;

-- 3. may the CALLER see a course of this shape? -----------------------------------------
/* Bound to auth.uid(); answers only about the caller. Level is not checked (the course page
   upsells the next level); everything else is. */
create or replace function public.course_audience_visible(p_tiers text[], p_batches uuid[], p_groups uuid[], p_none text[])
returns boolean
language sql stable security definer set search_path = public as $$
  with me as (select (select auth.uid()) as uid),
  mm as (
    select coalesce(m.membership_tier, 'general') as tier, m.batch_id
      from public.member_memberships m, me where m.user_id = me.uid
  )
  select
    not public.course_is_exclusive(p_tiers, p_batches, p_groups, p_none)
    -- programme grant (any date: an expired member still sees the course, to be told it ended)
    or (coalesce(cardinality(p_groups), 0) > 0
        and exists (select 1 from me, public.access_group_members m
                      join public.access_groups g on g.id = m.group_id and g.active
                     where m.user_id = me.uid and m.group_id = any (p_groups)))
    -- left-hand side, minus the level rule
    or ((select uid from me) is not null
        and coalesce(cardinality(p_none), 0) = 0
        and (coalesce(cardinality(p_tiers), 0) = 0
             or coalesce((select tier from mm), 'general') = any (p_tiers))
        and (coalesce(cardinality(p_batches), 0) = 0
             or (select batch_id from mm) = any (p_batches)));
$$;

-- 4. the one decision: why can't this user have this course? ----------------------------
/* null = allowed. 'group' | 'group_expired' | 'none' | 'level' | 'tier' | 'batch'.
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
begin
  select * into c from public.courses where id = p_course;
  if not found then return 'missing'; end if;

  -- right-hand side: an unexpired member of an active listed programme always passes
  v_g := case when coalesce(cardinality(c.audience_groups), 0) > 0
              then public.access_group_block(c.audience_groups, p_user) end;
  if coalesce(cardinality(c.audience_groups), 0) > 0 and v_g is null then return null; end if;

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
  if v_g = 'group_expired' then return 'group_expired'; end if;
  if v_left = 'none' and coalesce(cardinality(c.audience_groups), 0) > 0 then return 'group'; end if;
  return v_left;
end;
$$;

-- 5. enrolment trigger: same as 0280 plus the 'none' message --------------------------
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

-- 6. courses read policy ------------------------------------------------------------
drop policy if exists p_course_read on public.courses;
create policy p_course_read on public.courses for select
  using (
    ((status = 'published')
      and (not public.course_is_exclusive(audience_tiers, audience_batches, audience_groups, audience_none)
           or public.course_audience_visible(audience_tiers, audience_batches, audience_groups, audience_none)))
    or (author_id = (select auth.uid()))
    or (select public.is_platform_staff())
  );

-- 7. lessons ------------------------------------------------------------------------
-- Same name/signature as 0280: now "is this module in an exclusive course" (programme, membership,
-- batch or "No one"), so the free-preview shortcut in p_les_read skips all of them and previews
-- go through lesson_access_state, which applies the rule.
create or replace function public.module_is_special(p_module uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select public.course_is_exclusive(c.audience_tiers, c.audience_batches, c.audience_groups, c.audience_none)
                     from public.course_modules m join public.courses c on c.id = m.course_id
                    where m.id = p_module), false);
$$;

-- 0280 body; the programme-only check is replaced by course_audience_block for every exclusive
-- course (previews included). 'level' alone never locks a lesson (see header).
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

-- p_les_read is unchanged in text (0280); module_is_special now covers every exclusive course.

-- 8. course_curriculum: hide exclusive courses from non-matching callers, and lock their rows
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
                  or public.course_audience_visible(c.audience_tiers, c.audience_batches, c.audience_groups, c.audience_none)))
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

-- 9. purchasable_catalog: only courses the caller may see -------------------------------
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
              or (select public.is_platform_staff()))
    ), '[]'::jsonb)
  );
$function$;

-- 10. ai_platform_search: appended below (live body + the same visibility filter) ------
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
               or public.course_audience_visible(c.audience_tiers, c.audience_batches, c.audience_groups, c.audience_none))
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

-- 11. grants ---------------------------------------------------------------------------
-- Used inside RLS policies, so the caller's role must execute them. course_is_exclusive reads only
-- its arguments; course_audience_visible answers only about auth.uid().
revoke all on function public.course_is_exclusive(text[], uuid[], uuid[], text[])     from public;
revoke all on function public.course_audience_visible(text[], uuid[], uuid[], text[]) from public;
grant execute on function public.course_is_exclusive(text[], uuid[], uuid[], text[])     to anon, authenticated, service_role;
grant execute on function public.course_audience_visible(text[], uuid[], uuid[], text[]) to anon, authenticated, service_role;

-- course_audience_block takes an arbitrary user id: definer-internal only (as 0276).
revoke all on function public.course_audience_block(uuid, uuid) from public, anon, authenticated;
grant execute on function public.course_audience_block(uuid, uuid) to service_role;
-- Other replaced functions keep their existing grants (create or replace preserves them).

-- 12. shared links to a course the caller may not see: say "restricted", not "not found" -----
/* Returns { title } only when a PUBLISHED course with this slug exists and is hidden from the
   caller by the rule above; null otherwise (missing, draft, or visible — the page loads it
   normally). Reveals only the title, which the person already has a link to. */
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
     and not coalesce((select public.is_platform_staff()), false)
     and c.author_id is distinct from (select auth.uid())
   limit 1;
$$;
revoke all on function public.course_restricted_stub(text) from public;
grant execute on function public.course_restricted_stub(text) to anon, authenticated, service_role;
