-- ============================================================================
--  0237 — the surface kill-switch actually switches surfaces off
--
--  `platform_features.global_enabled` is the platform-wide off switch, and for
--  three of the five surfaces it did nothing at all.
--
--  `resolve_user_access` builds its entitlement map by walking
--  `plan_entitlements` for the member's plan and joining `platform_features`
--  onto it. A feature with no `plan_entitlements` row therefore never appeared
--  in the response — and `surface.communities`, `surface.products` and
--  `surface.tracker` have none. Both clients read a missing key as "visible
--  unless the server said no" (`sectionOn` in lib/surfaces.ts, deliberately, so
--  a phone in a tunnel does not lose the app). The two behaviours combined mean
--  a surface switched OFF in the admin kept showing everywhere.
--
--  Confirmed against the live database before writing this: `surface.communities`
--  is `global_enabled = false`, and `resolve_user_access` returned 22
--  entitlement keys with that key absent from all of them. Communities was
--  switched off on 2026-09-18 and has been on screen ever since.
--
--  Every globally disabled feature is now returned explicitly as
--  `enabled: false`, whether or not a plan grants it, and applied last so it
--  overrides whatever the plan said. A kill-switch that a plan can outvote is
--  not a kill-switch.
--
--  Only that block is added; the rest of the function is re-emitted exactly as
--  it was read from the live database.
-- ============================================================================

begin;

CREATE OR REPLACE FUNCTION public.resolve_user_access(p_user_id uuid DEFAULT auth.uid())
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  /* ---------------------------------------------------------------------
     The kill-switch, applied last so it wins.

     The map above is built by walking plan_entitlements for the member's
     plan, so a feature only appeared at all if it had a row there. Every
     surface flag without one — surface.communities, surface.products,
     surface.tracker — was simply absent from the response, and both clients
     read absent as "visible unless the server said no". So switching a
     section off in platform_features changed nothing: the section kept
     showing on the website and in the app.

     Now every globally disabled feature is returned explicitly as
     enabled:false, whether or not any plan grants it, and it overrides what
     the plan said. See migration 0237.
  --------------------------------------------------------------------- */
  select coalesce(v_ent, '{}'::jsonb) || coalesce(
           jsonb_object_agg(
             pf.feature_key,
             coalesce(v_ent -> pf.feature_key, '{}'::jsonb) || jsonb_build_object('enabled', false)
           ),
           '{}'::jsonb)
    into v_ent
    from public.platform_features pf
   where pf.global_enabled = false;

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
$function$;

commit;
