-- ============================================================================
-- 0136 — Per-course minimum plan: free / pro / max, cumulative.
--
-- Until now every published course was free to enroll for any signed-in member;
-- the only access line was per-lesson preview. This gives each course a
-- MINIMUM PLAN TIER an admin sets, and enforces it at enrollment:
--
--   free  → anyone (the default; nothing changes for existing courses)
--   pro   → Pro and Max members
--   max   → Max members only
--
-- Cumulative, deliberately: a Max member can take Pro and Free courses, a Pro
-- member can take Free and Pro. Paying more never removes access to a lower
-- tier — the opposite would be a bug a customer would (rightly) complain about.
--
-- Tiers reuse `plan_tier_rank` (0124), the one canonical ordering the whole
-- platform already ranks plans by, so a course tier and a subscription tier can
-- never disagree about what "pro" means.
-- ============================================================================

/* ---- 1. The column ------------------------------------------------------- */

alter table public.courses
  add column if not exists min_plan text not null default 'free'
    check (min_plan in ('free', 'pro', 'max'));

comment on column public.courses.min_plan is
  'Minimum subscription tier to ENROLL: free (anyone), pro (Pro & Max), max (Max only). Cumulative via plan_tier_rank. Course pages remain previewable to everyone.';

-- Every existing course stays open. Tiers are an admin decision, made per
-- course in the editor; nothing here guesses which courses should be paid.

/* ---- 2. Enrollment enforcement ------------------------------------------
   The client gates the button, but `enrollments` is insertable by any owner
   (p_enroll RLS, 0002), so the button is advisory until the row itself is
   guarded. A BEFORE INSERT trigger resolves the enrolling member's real plan
   and refuses when it out-ranks nothing — the same shape as the entitlement
   triggers on posts / products / events.

   Service role and staff are exempt: imports, comps and admin tooling enroll
   on a member's behalf and must not be second-guessed by a member-facing gate.
-------------------------------------------------------------------------- */

create or replace function public.course_min_plan(p_course uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(min_plan, 'free') from public.courses where id = p_course;
$$;

grant execute on function public.course_min_plan(uuid) to anon, authenticated;

create or replace function public.tg_enrollment_plan_gate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_required text;
  v_user_plan text;
begin
  -- Back-office callers bypass, like every other gate on this platform.
  if (select auth.role()) = 'service_role' then return new; end if;
  if public.is_platform_staff() then return new; end if;

  v_required := public.course_min_plan(new.course_id);
  if v_required is null or v_required = 'free' then
    return new;
  end if;

  -- The member's resolved tier — folds in comp memberships and the free-access
  -- campaign exactly as the rest of the app sees it, so a promo that grants Max
  -- also unlocks Max courses while it runs, and stops when it stops.
  v_user_plan := coalesce(
    public.resolve_user_access(new.user_id) #>> '{planCode}',
    'free'
  );

  if public.plan_tier_rank(v_user_plan) < public.plan_tier_rank(v_required) then
    raise exception 'This course needs the % plan', v_required
      using errcode = '42501',
            hint = 'upgrade_required',
            detail = format('{"feature":"lms.course","reason":"not_in_plan","plan":"%s"}', v_required);
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enrollment_plan_gate on public.enrollments;
create trigger trg_enrollment_plan_gate
  before insert on public.enrollments
  for each row execute function public.tg_enrollment_plan_gate();
