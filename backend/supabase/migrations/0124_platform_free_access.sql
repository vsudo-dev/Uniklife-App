-- ============================================================================
--  0124_platform_free_access.sql
--
--  "Everyone gets Max until the 14th."
--
--  There was no way to run that. The only tool for giving someone a paid plan
--  without payment is a complimentary membership, and a comp is one row per
--  user: a platform-wide giveaway would mean inserting a row for every member,
--  inserting more for everyone who signs up during the window, and then finding
--  and deactivating all of them again at the end. Every one of those steps can
--  half-fail, and a half-failed giveaway is worse than none — some accounts keep
--  the plan forever and nobody can tell which.
--
--  So this is a setting, not data. One row in system_settings holds
--  { enabled, plan_key, expires_at }, and the four functions that answer "what
--  plan is this user on" treat it as one more candidate tier alongside their
--  subscription and their comps. Consequences of doing it that way:
--
--   · Switching it off is instant and complete. Nothing was written per user,
--     so there is nothing to unwind — the next call resolves without it.
--   · It expires by itself. `expires_at` is compared to now() on every read,
--     so the giveaway ends on the date whether or not anyone remembers.
--   · Nobody is ever downgraded by it. Highest tier wins, so a paying Max
--     member during a Pro giveaway stays Max, and their real subscription is
--     untouched — no refunds, no proration, no lost period end.
--   · Every gate honours it for free, because they all already funnel through
--     these four functions: the DB triggers via effective_entitlement, the
--     client map via resolve_user_access, the badge via my_plan, and the
--     business quota / RLS insert check via entitled_plan_key.
--
--  The plan is chosen per campaign — Pro or Max, whatever is worth giving away
--  this month — rather than hardcoded to the top tier.
-- ============================================================================

/* ---- 1. The setting ------------------------------------------------------ */

insert into public.system_settings (key, value)
values (
  'free_access',
  '{"enabled":false,"plan_key":"max","expires_at":null,"note":null,"updated_at":null}'::jsonb
)
on conflict (key) do nothing;

-- Clients read this to render the "you have free Max until …" banner. A
-- giveaway announces itself by design, so there is nothing here to keep secret.
drop policy if exists p_system_settings_free_access_read on public.system_settings;
create policy p_system_settings_free_access_read on public.system_settings
  for select using (key = 'free_access');

/* ---- 2. Tier naming, in one place ---------------------------------------
   The same `starter/professional → pro, business/enterprise → max` fold and
   the same `max=3, pro=2, else 1` ranking were copy-pasted across four
   functions, which is how 0113's bug happened — one copy drifted. Both are
   named once here and the rewrites below call them.
------------------------------------------------------------------------- */

create or replace function public.plan_tier_key(p_key text)
returns text
language sql
immutable
as $$
  select case
    when p_key in ('starter','professional','pro') then 'pro'
    when p_key in ('business','enterprise','max')  then 'max'
    else 'free'
  end;
$$;

create or replace function public.plan_tier_rank(p_key text)
returns int
language sql
immutable
as $$
  select case public.plan_tier_key(p_key) when 'max' then 3 when 'pro' then 2 else 1 end;
$$;

comment on function public.plan_tier_key(text) is
  'Canonical tier (free/pro/max) for any plan key, including the legacy names.';
comment on function public.plan_tier_rank(text) is
  'Orderable tier rank for a plan key: max=3, pro=2, everything else 1.';

/* ---- 3. The giveaway reader ---------------------------------------------
   Returns {active, plan_key, expires_at}. `active` already accounts for the
   expiry date and for a plan key that would not actually grant anything, so no
   caller has to re-check either. A giveaway of 'free' is not a giveaway, and
   silently resolving to nothing is exactly the failure this returns false for.
------------------------------------------------------------------------- */

create or replace function public.platform_free_access()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v      jsonb;
  v_plan text;
  v_exp  timestamptz;
begin
  select value into v from public.system_settings where key = 'free_access';

  if v is null or coalesce((v->>'enabled')::boolean, false) = false then
    return jsonb_build_object('active', false, 'plan_key', null, 'expires_at', null);
  end if;

  v_plan := public.plan_tier_key(nullif(v->>'plan_key', ''));
  v_exp  := nullif(v->>'expires_at', '')::timestamptz;

  -- An open-ended giveaway (null expiry) stays on until someone switches it
  -- off; that is a deliberate choice an admin can make, not an oversight.
  if v_plan = 'free' or (v_exp is not null and v_exp <= now()) then
    return jsonb_build_object('active', false, 'plan_key', null, 'expires_at', null);
  end if;

  return jsonb_build_object('active', true, 'plan_key', v_plan, 'expires_at', v_exp);
end;
$$;

comment on function public.platform_free_access() is
  'The platform-wide free-access campaign, already resolved for expiry: {active, plan_key, expires_at}.';

revoke all on function public.platform_free_access() from public;
grant execute on function public.platform_free_access() to anon, authenticated, service_role;

/* ---- 4. effective_entitlement — what the triggers enforce ----------------
   Unchanged except for the giveaway candidate and the shared tier helpers.
   This is the one the BEFORE INSERT triggers call, so folding it in here is
   what makes the giveaway real rather than cosmetic.
------------------------------------------------------------------------- */

create or replace function public.effective_entitlement(p_user_id uuid, p_feature text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_plan       text := 'free';
  v_comp_plan  text;
  v_free       jsonb;
  v_enabled    boolean;
  v_limit      bigint;
  v_unit       text;
  v_used       bigint := 0;
  v_ps         timestamptz;
  v_pe         timestamptz;
  v_live       bigint;
begin
  if p_user_id is not null then
    select plan_key into v_comp_plan
      from public.complimentary_memberships
     where user_id = p_user_id and active = true
       and (expires_at is null or expires_at > now())
     order by expires_at desc nulls first
     limit 1;

    if v_comp_plan is not null then
      v_plan := v_comp_plan;
    else
      select plan_key into v_plan
        from public.user_subscriptions
       where user_id = p_user_id
         and status in ('active','trialing','past_due','grace_period','cancel_at_period_end')
         and (current_period_end is null or current_period_end > now())
       order by updated_at desc
       limit 1;
    end if;

    -- The platform-wide giveaway, if one is running. Only ever an upgrade:
    -- a member already on a higher tier keeps it.
    v_free := public.platform_free_access();
    if coalesce((v_free->>'active')::boolean, false)
       and public.plan_tier_rank(v_free->>'plan_key') > public.plan_tier_rank(v_plan) then
      v_plan := v_free->>'plan_key';
    end if;
  end if;

  v_plan := public.plan_tier_key(v_plan);

  -- Plan config ∩ global kill-switch ∩ per-user override, in one read.
  select (pe.enabled and coalesce(pf.global_enabled, true) and coalesce(ov.enabled, true)),
         coalesce(ov.limit_value, pe.limit_value),
         pe.limit_unit
    into v_enabled, v_limit, v_unit
    from public.plan_entitlements pe
    left join public.platform_features pf on pf.feature_key = pe.feature_key
    left join public.user_entitlement_overrides ov
      on ov.user_id = p_user_id and ov.feature_key = pe.feature_key
     and (ov.expires_at is null or ov.expires_at > now())
   where pe.plan_key = v_plan and pe.feature_key = p_feature
   limit 1;

  -- A feature with no row for this plan is simply not granted.
  if not found then
    return jsonb_build_object('plan', v_plan, 'feature', p_feature, 'configured', false,
                              'enabled', false, 'limit', null, 'unit', null,
                              'used', 0, 'remaining', 0, 'unlimited', false);
  end if;

  v_live := public.entitlement_live_count(p_user_id, p_feature);
  if v_live is not null then
    v_used := v_live;
  elsif v_unit is not null then
    select period_start, period_end into v_ps, v_pe from public.entitlement_period(v_unit);
    select coalesce(case when v_unit = 'bytes' then su.usage_bytes else su.usage_count end, 0)
      into v_used
      from public.subscription_usage su
     where su.user_id = p_user_id and su.feature_key = p_feature
       and su.period_start = v_ps
     limit 1;
    v_used := coalesce(v_used, 0);
  end if;

  return jsonb_build_object(
    'plan', v_plan,
    'feature', p_feature,
    'configured', true,
    'enabled', coalesce(v_enabled, false),
    'limit', v_limit,
    'unit', v_unit,
    'used', v_used,
    'unlimited', (v_limit is not null and v_limit < 0),
    'remaining', case
                   when v_limit is null then null            -- boolean feature
                   when v_limit < 0 then null                -- unlimited
                   else greatest(0, v_limit - v_used)
                 end
  );
end;
$$;

grant execute on function public.effective_entitlement(uuid, text) to authenticated;

/* ---- 5. resolve_user_access — the map the clients read -------------------
   Adds `source = 'promo'` so the UI can say *why* someone has Max without
   guessing, and reports the campaign end as the period end so "until 14 Aug"
   comes from the same place the entitlement does.
------------------------------------------------------------------------- */

create or replace function public.resolve_user_access(p_user_id uuid default auth.uid())
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_plan text := 'free';
  v_source text := 'free';
  v_status text := 'active';
  v_cycle text := 'monthly';
  v_autopay boolean := false;
  v_period_end timestamptz;
  v_next timestamptz;
  v_ent jsonb := '{}'::jsonb;
  v_comp_plan text;
  v_comp_exp timestamptz;
  v_free jsonb;
  v_free_plan text;
begin
  if p_user_id is not null then
    select plan_key, expires_at into v_comp_plan, v_comp_exp
    from complimentary_memberships
    where user_id = p_user_id and active = true
      and (expires_at is null or expires_at > now())
    order by expires_at desc nulls first
    limit 1;

    if v_comp_plan is not null then
      v_plan := v_comp_plan; v_source := 'comp'; v_status := 'active';
      v_period_end := v_comp_exp;
    else
      select plan_key, cycle, status, current_period_end, coalesce((meta->>'autopay')::boolean, false)
        into v_plan, v_cycle, v_status, v_period_end, v_autopay
      from user_subscriptions
      where user_id = p_user_id
        and status in ('active','trialing','past_due','grace_period','cancel_at_period_end')
      order by updated_at desc
      limit 1;
      if found then
        v_source := 'subscription'; v_next := v_period_end;
      else
        v_plan := 'free'; v_source := 'free';
      end if;
    end if;

    -- Platform-wide giveaway. Wins only when it is worth more than what the
    -- member already has; their own subscription rows are never touched, so
    -- switching the campaign off restores exactly this state.
    v_free := public.platform_free_access();
    v_free_plan := v_free->>'plan_key';
    if coalesce((v_free->>'active')::boolean, false)
       and public.plan_tier_rank(v_free_plan) > public.plan_tier_rank(v_plan) then
      v_plan       := v_free_plan;
      v_source     := 'promo';
      v_status     := 'active';
      v_period_end := nullif(v_free->>'expires_at', '')::timestamptz;
      v_next       := null;   -- nothing is going to be charged for this
    end if;
  end if;

  v_plan := public.plan_tier_key(v_plan);

  select coalesce(jsonb_object_agg(pe.feature_key, jsonb_strip_nulls(jsonb_build_object(
      'enabled', (pe.enabled and coalesce(pf.global_enabled, true) and coalesce(ov.enabled, true)),
      'limit',   coalesce(ov.limit_value, pe.limit_value),
      'unit',    pe.limit_unit,
      'used',    coalesce(live.n, u.used),
      'remaining', case
                     when coalesce(ov.limit_value, pe.limit_value) is null then null
                     when coalesce(ov.limit_value, pe.limit_value) < 0 then null
                     else greatest(0, coalesce(ov.limit_value, pe.limit_value)
                                      - coalesce(live.n, u.used, 0))
                   end
    ))), '{}'::jsonb)
  into v_ent
  from public.plan_entitlements pe
  left join public.platform_features pf on pf.feature_key = pe.feature_key
  left join public.user_entitlement_overrides ov
    on ov.user_id = p_user_id and ov.feature_key = pe.feature_key
    and (ov.expires_at is null or ov.expires_at > now())
  left join lateral (
    select case when pe.limit_unit = 'bytes' then su.usage_bytes else su.usage_count end as used
    from public.subscription_usage su
    where su.user_id = p_user_id and su.feature_key = pe.feature_key
      and now() >= su.period_start and now() < su.period_end
    order by su.period_start desc
    limit 1
  ) u on true
  left join lateral (
    select public.entitlement_live_count(p_user_id, pe.feature_key) as n
  ) live on true
  where pe.plan_key = v_plan;

  return jsonb_build_object(
    'planCode', v_plan,
    'source', v_source,
    'subscriptionStatus', v_status,
    'billingCycle', v_cycle,
    'autoPayEnabled', v_autopay,
    'currentPeriodEnd', v_period_end,
    'nextChargeAt', v_next,
    'enforcementMode', public.entitlement_mode(),
    'entitlements', v_ent
  );
end;
$$;

grant execute on function public.resolve_user_access(uuid) to anon, authenticated;

/* ---- 6. my_plan — the tier badge ----------------------------------------
   Without this the giveaway would be invisible: a member would have Max
   limits while every badge in both apps still read Free. 0113 asked for the
   candidate query to be shared the next time this was edited, so it now ranks
   through plan_tier_rank() with the others.
------------------------------------------------------------------------- */

create or replace function public.my_plan()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_email text;
  v_key   text := 'free';
  v_end   timestamptz;
  v_cyc   text;
  v_plan  record;
  v_free  jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('plan_key', 'free', 'tier_tag', null);
  end if;

  -- Comps can be granted to an email before the account exists, so the lookup
  -- below needs both identifiers. Readable here only because this is a definer
  -- function; clients never see auth.users.
  select lower(u.email) into v_email from auth.users u where u.id = v_uid;

  v_free := public.platform_free_access();

  with candidates as (
    select s.plan_key, s.current_period_end, s.cycle
      from public.user_subscriptions s
     where s.user_id = v_uid
       -- Entitled statuses. 'canceled' is the only one that means access ended;
       -- past_due keeps access until the paid period actually closes.
       and s.status in ('active', 'comp', 'trialing', 'past_due')
       and (s.current_period_end is null or s.current_period_end > now())
    union all
    select c.plan_key, c.expires_at, null::text
      from public.complimentary_memberships c
     where c.active
       and (c.user_id = v_uid or (v_email is not null and lower(c.email) = v_email))
       and (c.starts_at is null or c.starts_at <= now())
       and (c.expires_at is null or c.expires_at > now())
    union all
    -- The platform-wide giveaway. Already expiry-checked by the reader, and it
    -- competes on tier like any other candidate rather than overriding them.
    select v_free->>'plan_key', nullif(v_free->>'expires_at', '')::timestamptz, null::text
     where coalesce((v_free->>'active')::boolean, false)
  )
  select plan_key, current_period_end, cycle
    into v_key, v_end, v_cyc
    from candidates
   order by public.plan_tier_rank(plan_key) desc,
            -- Among equal tiers prefer the one that lasts longest; nulls are
            -- open-ended and therefore best.
            current_period_end desc nulls first
   limit 1;

  if v_key is null then v_key := 'free'; end if;

  select key, name, tier_tag, tier_tag_from, tier_tag_to
    into v_plan
    from public.subscription_plans
   where key = v_key
   limit 1;

  return jsonb_build_object(
    'plan_key', v_key,
    'plan_name', coalesce(v_plan.name, initcap(v_key)),
    'cycle', v_cyc,
    'current_period_end', v_end,
    'tier_tag', v_plan.tier_tag,
    'tier_tag_from', v_plan.tier_tag_from,
    'tier_tag_to', v_plan.tier_tag_to
  );
end;
$$;

revoke all on function public.my_plan() from public, anon;
grant execute on function public.my_plan() to authenticated;

/* ---- 7. entitled_plan_key — the server-side answer -----------------------
   Feeds user_business_quota() and, through can_create_business(), the RLS
   check on inserting a business. Miss it and a member on a free-access Max
   would be told they have Max everywhere and still be refused a second
   business — the exact shape of the 0113 bug.
------------------------------------------------------------------------- */

create or replace function public.entitled_plan_key(uid uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  with promo as (
    select public.platform_free_access() as j
  ),
  candidates as (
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
    union all
    select p.j->>'plan_key', nullif(p.j->>'expires_at', '')::timestamptz
      from promo p
     where coalesce((p.j->>'active')::boolean, false)
  )
  select coalesce(
    (select plan_key
       from candidates
      order by public.plan_tier_rank(plan_key) desc,
               -- Among equal tiers prefer the longest-lived; nulls are open-ended.
               current_period_end desc nulls first
      limit 1),
    'free'
  );
$$;

comment on function public.entitled_plan_key(uuid) is
  'The plan key a user is entitled to (subscriptions + comps + any platform-wide free-access campaign), or ''free''.';

revoke all on function public.entitled_plan_key(uuid) from public, anon;
grant execute on function public.entitled_plan_key(uuid) to authenticated, service_role;
