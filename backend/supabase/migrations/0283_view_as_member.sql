-- 0283 — "Login as (view only)": a read-only preview of the app as one member sees it.
--
-- WHAT THIS IS
--   Staff holding the new permission `users.view_as` can ask the database "what would member X
--   see?" — their profile as the app shows it, their level / membership / batch / programmes with
--   dates, the events they registered for, and every course with X's own visibility, enrol
--   decision, enrolment, progress, access source and lesson-lock summary.
--
-- WHAT THIS IS NOT
--   It is NOT a session takeover. Nothing here mints a token, signs in as the member, or writes
--   anything on their behalf. Every function below only READS (plus one audit row). The admin's
--   own session stays the admin's, so a stray click in the preview can never post, pay, message
--   or enrol as the member.
--
-- DECISIONS
--   • The 0282 rule is reused, not copied, wherever it already takes a user id:
--     course_audience_block(course, user), access_group_block(groups, user),
--     lesson_access_state(lesson, user), lms_access_expired(user), member_level(user).
--   • course_audience_visible (0282) is bound to auth.uid() and sits inside the courses RLS policy,
--     so it is left untouched (same signature, same body, same plan). Its user-parameterised twin
--     course_audience_visible_for() below has the identical body with auth.uid() replaced by
--     p_user; it is definer-internal (no anon/authenticated execute). Change both together.
--   • Every call writes an audit_logs row (who viewed whom, when) via write_audit_log, which itself
--     demands an active staff row.
--   • `users.view_as` is flagged is_dangerous (0223): it is never bundled into a permission group,
--     so it has to be ticked on purpose for a role or a staff member. Owner / super admin hold it
--     through has_platform_permission's short-circuit; nobody else is granted it here.
--
-- Idempotent: on conflict, create or replace, revoke/grant. No transaction control inside.

-- 1. permission ---------------------------------------------------------------------------
insert into public.platform_permissions (key, name, description, group_key)
values (
  'users.view_as',
  'View app as a member (read-only)',
  'Open "Login as (view only)": see the app as one member sees it — profile, courses (visible, locked and why), access and events. Read-only: no session is created and nothing can be changed as the member. Every use is audit-logged.',
  coalesce((select group_key from public.platform_permissions where key = 'users.write'), 'platform')
)
on conflict (key) do update
  set name = excluded.name, description = excluded.description;

update public.platform_permissions set is_dangerous = true where key = 'users.view_as';
-- Dangerous keys are never bundled (0223 invariant).
delete from public.platform_permission_group_items i
 using public.platform_permissions p
 where p.id = i.permission_id and p.key = 'users.view_as';

-- 2. visibility for an arbitrary user (twin of course_audience_visible, see header) -------
create or replace function public.course_audience_visible_for(p_user uuid, p_tiers text[], p_batches uuid[], p_groups uuid[], p_none text[])
returns boolean
language sql stable security definer set search_path = public as $$
  with me as (select p_user as uid),
  mm as (
    select coalesce(m.membership_tier, 'general') as tier, m.batch_id
      from public.member_memberships m, me where m.user_id = me.uid
  )
  select
    not public.course_is_exclusive(p_tiers, p_batches, p_groups, p_none)
    or (coalesce(cardinality(p_groups), 0) > 0
        and exists (select 1 from me, public.access_group_members m
                      join public.access_groups g on g.id = m.group_id and g.active
                     where m.user_id = me.uid and m.group_id = any (p_groups)))
    or ((select uid from me) is not null
        and coalesce(cardinality(p_none), 0) = 0
        and (coalesce(cardinality(p_tiers), 0) = 0
             or coalesce((select tier from mm), 'general') = any (p_tiers))
        and (coalesce(cardinality(p_batches), 0) = 0
             or (select batch_id from mm) = any (p_batches)));
$$;
revoke all on function public.course_audience_visible_for(uuid, text[], uuid[], uuid[], text[]) from public, anon, authenticated;
grant execute on function public.course_audience_visible_for(uuid, text[], uuid[], uuid[], text[]) to service_role;

-- 3. the preview ------------------------------------------------------------------------------
/* p_course null  → every published course (the Learning catalogue as the member sees it).
   p_course given → that course only (any status, for the course editor), with per-lesson states. */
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
           public.access_group_block(c.audience_groups, p_user) as v_gblock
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
      'course', to_jsonb(r) - array['v_visible','v_block','v_enrolled_at','v_gblock','total','done','unlocked','reasons','lessons'],
      -- Exactly the courses RLS rule (0282 p_course_read) for this member: an enrolled member who
      -- no longer matches is hidden in the app too, so the preview says so.
      'visible', (r.status = 'published' and r.v_visible) or (r.author_id = p_user) is true,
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

revoke all on function public.admin_view_as_member(uuid, uuid) from public, anon;
grant execute on function public.admin_view_as_member(uuid, uuid) to authenticated, service_role;

comment on function public.admin_view_as_member(uuid, uuid) is
  'Read-only "Login as (view only)" preview of one member (0283). Requires users.view_as; audit-logged; never creates a session or writes as the member.';

-- 4. edit mode ---------------------------------------------------------------------------------
/* users.edit_as unlocks the "Edit" toggle on the Login-as screen. The edits themselves still go
   through the existing staff paths (admin-ops: update_user_details, bulk_update_members,
   group_*, lms_*), unchanged, so a holder ALSO needs whatever those already demand
   (users.write / admin.access, learning.write). edit_as narrows; it never widens. */
insert into public.platform_permissions (key, name, description, group_key)
values (
  'users.edit_as',
  'Edit a member while viewing as them',
  'In "Login as", switch on Edit to change the member''s profile and access (level, membership, batch, validity, special programmes, course enrolments) in place. Changes run as you, through the normal staff tools, and are logged under your name. Never allows posting, messaging, paying or anything that would appear as the member''s own action.',
  coalesce((select group_key from public.platform_permissions where key = 'users.write'), 'platform')
)
on conflict (key) do update
  set name = excluded.name, description = excluded.description;

update public.platform_permissions set is_dangerous = true where key = 'users.edit_as';
delete from public.platform_permission_group_items i
 using public.platform_permissions p
 where p.id = i.permission_id and p.key = 'users.edit_as';

/* One audit row per field changed from the Login-as screen: actor, target, field, old → new.
   Written in addition to the row the staff path itself writes, so the audit log shows the change
   was made from inside the member view. */
create or replace function public.admin_view_as_log_edit(p_user uuid, p_field text, p_old jsonb, p_new jsonb)
returns uuid
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if not coalesce(public.has_platform_permission('users.edit_as'), false) then
    raise exception 'Not allowed: users.edit_as is required' using errcode = '42501';
  end if;
  if p_user is null or not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'No such member' using errcode = 'P0002';
  end if;
  if p_field is null or length(btrim(p_field)) = 0 or length(p_field) > 80 then
    raise exception 'Field is required' using errcode = '22023';
  end if;
  return public.write_audit_log(
    p_action       => 'users.edit_as',
    p_subject_type => 'user',
    p_subject_id   => p_user::text,
    p_meta         => jsonb_build_object('field', btrim(p_field), 'via', 'login_as'),
    p_old_value    => p_old,
    p_new_value    => p_new
  );
end;
$$;

revoke all on function public.admin_view_as_log_edit(uuid, text, jsonb, jsonb) from public, anon;
grant execute on function public.admin_view_as_log_edit(uuid, text, jsonb, jsonb) to authenticated, service_role;
