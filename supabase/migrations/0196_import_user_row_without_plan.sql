-- ============================================================================
--  0196_import_user_row_without_plan.sql
--
--  The bulk importer stops deciding anything about subscriptions.
--
--  `p_import_user_row` (0099) does five things in one transaction, and one of
--  them was "grant the plan": it wrote `user_subscriptions` and stamped
--  `businesses.plan_key`. Subscriptions were removed from the platform in 0195,
--  so the importer has no business taking a plan word at all — and it used to
--  FAIL a row over an unrecognised one, which means a sheet exported from the
--  old platform could lose hundreds of members to a column the platform no
--  longer has an opinion about.
--
--  WHY A WRAPPER RATHER THAN A REWRITTEN BODY
--
--  The 0099 body is three hundred lines of carefully-reasoned idempotency:
--  which business a re-imported row refers to, why the slug is not regenerated
--  on rename, when the district community is joined. Retyping it here to delete
--  one branch would put a second copy of all that reasoning in the tree, and
--  the copy would start drifting the moment either was touched.
--
--  So the plan-free entry point is a wrapper that calls the original with
--  `p_plan => 'free'`. That branch is already a documented no-op — "Nothing to
--  grant. An existing paid subscription is deliberately left alone" — so no
--  subscription row is written, and no row can fail over a plan word, because
--  the caller no longer supplies one.
--
--  The old ten-argument signature stays callable but is no longer called by
--  anything we ship. It cannot be reached by accident from the new one:
--  `p_plan` has no default, so a call that names only the eight arguments below
--  resolves to the wrapper unambiguously.
--
--  Existing `user_subscriptions` rows are NOT touched. They record what people
--  were once granted, and deleting them would destroy the only trace of it for
--  no benefit — nothing reads them to decide access any more.
-- ============================================================================

create or replace function public.p_import_user_row(
  p_user_id       uuid,
  p_name          text,
  p_phone         text,
  p_business_name text,
  p_business_type text,
  p_city          text,
  p_district      text,
  p_join_district boolean default true
) returns jsonb
language sql
security definer
set search_path = public
as $$
  select public.p_import_user_row(
    p_user_id       => p_user_id,
    p_name          => p_name,
    p_phone         => p_phone,
    p_business_name => p_business_name,
    p_business_type => p_business_type,
    p_city          => p_city,
    p_district      => p_district,
    -- The one value this wrapper exists to pin. 'free' takes the no-op branch:
    -- no subscription row, and no way to fail the import over a plan word.
    p_plan          => 'free',
    p_plan_months   => 0,
    p_join_district => p_join_district
  );
$$;

comment on function public.p_import_user_row(
  uuid, text, text, text, text, text, text, boolean
) is
  'One imported user in one transaction: profile, business page, district community. '
  'Plan-free entry point (0196) — delegates to the 0099 body with p_plan => free. '
  'The member level is written separately by the admin-import edge function, and is '
  'the only thing an import now decides about a member''s access.';

revoke all on function public.p_import_user_row(
  uuid, text, text, text, text, text, text, boolean
) from public;
revoke all on function public.p_import_user_row(
  uuid, text, text, text, text, text, text, boolean
) from anon, authenticated;
grant execute on function public.p_import_user_row(
  uuid, text, text, text, text, text, text, boolean
) to service_role;
