-- ============================================================================
--  0200_business_quota_reads_real_entitlement.sql
--
--  RENUMBERED from 0113 on 2026-09-11. It shared that number with
--  0113_ai_member_context.sql, so the ledger could only ever record one of
--  them and `db push` would have tried to replay this one forever. The body
--  was applied long ago (user_business_quota reads plan_entitlements live);
--  only its bookkeeping was missing. Nothing here re-runs — it is recorded as
--  applied under the new number.
--
--  A Max member was being given the Free plan's business allowance.
--
--  user_business_quota() has answered "how many businesses may this user own"
--  since 0032, and it resolved the plan itself rather than asking the same
--  source everything else asks. Two things had moved on underneath it:
--
--  1. STATUS. It counted `status in ('active','trialing')`. my_plan() (0087)
--     treats active / comp / trialing / past_due as entitled, and also honours
--     complimentary_memberships. A comped Max account — how staff grant the
--     plan — matched none of that here and fell through to 'free'.
--
--  2. THE LIMIT TABLE. plan_business_limits is a leftover from when the tiers
--     were starter/professional/business/enterprise. It has no row for 'pro'
--     or 'max' at all, so even a correctly resolved Max plan hit
--     `if incl is null then incl := 1`. The live registry that the client and
--     resolve_user_access read is plan_entitlements, where business.profiles
--     is free=1, pro=1, max=3.
--
--  Either bug alone caps a paying account at one business; together they made
--  the failure look like the plan was not applied at all. Observed on the live
--  DB: a Max (comp) account holding two businesses reported
--  included=1, used=2, remaining=0 — already over a quota it should not have
--  been under.
--
--  This migration adds one function that answers "which plan is this user
--  entitled to", so the next thing that needs the answer has somewhere correct
--  to ask, and rewires the quota to it plus the real limit registry.
--
--  Deliberately NOT touching my_plan(): it is already correct, it is what the
--  tier badge everywhere depends on, and its jsonb contract is wider than this.
--  It should adopt entitled_plan_key() the next time it is edited — the logic
--  below is a copy of its candidate query and the two must not drift again.
-- ============================================================================

/* ---------------------- which plan is a user entitled to ------------------- */

create or replace function public.entitled_plan_key(uid uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  -- Mirrors my_plan()'s candidate set. 'canceled' is the only status that means
  -- access has ended; past_due keeps it until the paid period actually closes,
  -- and a null current_period_end is open-ended rather than expired.
  with candidates as (
    select s.plan_key, s.current_period_end
      from public.user_subscriptions s
     where s.user_id = uid
       and s.status in ('active', 'comp', 'trialing', 'past_due')
       and (s.current_period_end is null or s.current_period_end > now())
    union all
    -- Comps may be granted to an email before the account exists, so match on
    -- either identifier, exactly as my_plan() does.
    select c.plan_key, c.expires_at
      from public.complimentary_memberships c
     where c.active
       and (
         c.user_id = uid
         or (c.email is not null
             and lower(c.email) = (select lower(u.email) from auth.users u where u.id = uid))
       )
       and (c.starts_at is null or c.starts_at <= now())
       and (c.expires_at is null or c.expires_at > now())
  )
  select coalesce(
    (select plan_key
       from candidates
      order by case plan_key when 'max' then 3 when 'pro' then 2 else 1 end desc,
               -- Among equal tiers prefer the longest-lived; nulls are open-ended.
               current_period_end desc nulls first
      limit 1),
    'free'
  );
$$;

comment on function public.entitled_plan_key(uuid) is
  'The plan key a user is entitled to (subscriptions + comps), or ''free''. Server-side counterpart to my_plan() for an arbitrary uid.';

revoke all on function public.entitled_plan_key(uuid) from public, anon;
grant execute on function public.entitled_plan_key(uuid) to authenticated, service_role;

/* --------------------------- the business quota --------------------------- */

create or replace function public.user_business_quota(uid uuid)
returns table (included int, extra int, used int, remaining int)
language plpgsql
stable
security definer
set search_path = 'public'
as $$
declare
  plan text := 'free';
  incl int;
  ext int := 0;
  u int := 0;
begin
  plan := public.entitled_plan_key(uid);

  -- plan_entitlements is the live registry staff edit; -1 there already means
  -- unlimited, which is the same convention this function returns.
  select case when pe.enabled then coalesce(pe.limit_value, -1) else 0 end
    into incl
    from public.plan_entitlements pe
   where pe.plan_key = plan
     and pe.feature_key = 'business.profiles'
   limit 1;

  -- Fall back to the legacy table for tiers that predate the registry, then to
  -- one, so an unknown plan can never be left with a null allowance.
  if incl is null then
    select included_businesses into incl
      from public.plan_business_limits where plan_key = plan;
  end if;
  if incl is null then incl := 1; end if;

  select coalesce(extra_slots, 0) into ext
    from public.user_business_slots where user_id = uid;
  if ext is null then ext := 0; end if;

  select count(*)::int into u
    from public.business_members m
    join public.businesses b on b.id = m.business_id
   where m.user_id = uid
     and m.role in ('owner', 'co_owner')
     and m.status = 'active'
     and b.status <> 'deleted';

  return query select
    incl,
    ext,
    u,
    case when incl < 0 then -1 else greatest(0, incl + ext - u) end;
end;
$$;

comment on function public.user_business_quota(uuid) is
  'Business allowance for a user: entitled plan (incl. comps) × plan_entitlements(business.profiles), plus purchased slots.';
