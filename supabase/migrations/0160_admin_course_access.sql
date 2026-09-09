-- ============================================================================
--  0160_admin_course_access.sql
--  Staff administrative policy and functions to grant/revoke course access
--  both individually and in bulk.
-- ============================================================================

-- 1. Staff RLS policy on enrollments for insert / delete / update
drop policy if exists p_enroll_staff_manage on public.enrollments;
create policy p_enroll_staff_manage on public.enrollments
  for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());

-- 2. Security definer bulk/individual grant function
create or replace function public.admin_grant_course_access(
  p_user_ids uuid[],
  p_course_ids uuid[],
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_cid uuid;
  v_inserted int := 0;
  v_caller uuid := auth.uid();
begin
  if not public.is_platform_staff() and (select auth.role()) <> 'service_role' then
    raise exception 'Forbidden — platform staff permission required' using errcode = '42501';
  end if;

  if p_user_ids is null or array_length(p_user_ids, 1) = 0 then
    return jsonb_build_object('ok', true, 'inserted', 0);
  end if;
  if p_course_ids is null or array_length(p_course_ids, 1) = 0 then
    return jsonb_build_object('ok', true, 'inserted', 0);
  end if;

  foreach v_uid in array p_user_ids loop
    foreach v_cid in array p_course_ids loop
      insert into public.enrollments (user_id, course_id, enrolled_at)
      values (v_uid, v_cid, now())
      on conflict (course_id, user_id) do nothing;
      if found then
        v_inserted := v_inserted + 1;
      end if;
    end loop;
  end loop;

  -- Log audit event
  begin
    insert into public.audit_logs (actor_id, action, subject_type, subject_id, reason, meta)
    values (
      v_caller,
      'LMS Course Access Granted (Admin)',
      'course',
      null,
      p_reason,
      jsonb_build_object(
        'user_count', array_length(p_user_ids, 1),
        'course_count', array_length(p_course_ids, 1),
        'inserted_enrollments', v_inserted
      )
    );
  exception when others then
    -- audit is optional
  end;

  return jsonb_build_object('ok', true, 'inserted', v_inserted);
end;
$$;

grant execute on function public.admin_grant_course_access(uuid[], uuid[], text) to authenticated;

-- 3. Security definer bulk/individual revoke function
create or replace function public.admin_revoke_course_access(
  p_user_ids uuid[],
  p_course_ids uuid[],
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted int := 0;
  v_caller uuid := auth.uid();
begin
  if not public.is_platform_staff() and (select auth.role()) <> 'service_role' then
    raise exception 'Forbidden — platform staff permission required' using errcode = '42501';
  end if;

  if p_user_ids is null or array_length(p_user_ids, 1) = 0 then
    return jsonb_build_object('ok', true, 'deleted', 0);
  end if;
  if p_course_ids is null or array_length(p_course_ids, 1) = 0 then
    return jsonb_build_object('ok', true, 'deleted', 0);
  end if;

  delete from public.enrollments
  where user_id = any(p_user_ids)
    and course_id = any(p_course_ids);
  get diagnostics v_deleted = row_count;

  -- Update course learner counts
  update public.courses c
  set learner_count = (select count(*)::int from public.enrollments e where e.course_id = c.id)
  where c.id = any(p_course_ids);

  -- Log audit event
  begin
    insert into public.audit_logs (actor_id, action, subject_type, subject_id, reason, meta)
    values (
      v_caller,
      'LMS Course Access Revoked (Admin)',
      'course',
      null,
      p_reason,
      jsonb_build_object(
        'user_count', array_length(p_user_ids, 1),
        'course_count', array_length(p_course_ids, 1),
        'deleted_enrollments', v_deleted
      )
    );
  exception when others then
    -- audit is optional
  end;

  return jsonb_build_object('ok', true, 'deleted', v_deleted);
end;
$$;

grant execute on function public.admin_revoke_course_access(uuid[], uuid[], text) to authenticated;
