-- 0052_subscription_v2.sql
-- ===========================================================================
-- Subscription V2 — Free / Pro / Max + dynamic entitlement engine.
--
-- Phase 1 (plans) + Phase 2 (feature registry, entitlements, usage) + Phase 3
-- (resolve_user_access engine). Builds ON the existing monetization schema
-- (subscription_plans, user_subscriptions, payments, complimentary_memberships)
-- — no parallel architecture. Existing checkout/webhook keep working: plans are
-- still priced by subscription_plans.monthly/yearly and keyed by `key`.
--
-- Safe on the live DB: old plans are kept (deactivated) so existing
-- user_subscriptions still resolve; existing subs are migrated to pro/max.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. Extend subscription_plans with V2 fields (all nullable / defaulted).
-- ---------------------------------------------------------------------------
alter table public.subscription_plans
  add column if not exists code text,
  add column if not exists gst_percentage numeric(5,2) not null default 18,
  add column if not exists trial_days int not null default 0,
  add column if not exists grace_period_days int not null default 3,
  add column if not exists badge_text text,
  add column if not exists is_public boolean not null default true,
  add column if not exists razorpay_plan_id_monthly text,
  add column if not exists razorpay_plan_id_yearly text;

update public.subscription_plans set code = key where code is null;

-- ---------------------------------------------------------------------------
-- 2. Reseed Free / Pro / Max (upsert by key). Old plans stay as rows but are
--    deactivated + hidden so existing subscriptions still resolve.
-- ---------------------------------------------------------------------------
insert into public.subscription_plans
  (key, code, name, tagline, monthly, yearly, popular, is_public, active,
   ai_credits, storage, badge_text, grace_period_days, sort_order, highlights)
values
  ('free', 'free', 'Free', 'Explore Uniklife and get your business online',
   0, 0, false, true, true, '0', '100 MB', null, 3, 0,
   '["Browse feed, businesses, events & public LMS","10 posts / month","10 connections / month","1 basic business profile","3 catalogue items","100 MB storage"]'::jsonb),
  ('pro', 'pro', 'Pro', 'For active founders, SMEs & professionals',
   499, 4999, true, true, true, '100 / mo', '5 GB', 'MOST POPULAR', 3, 1,
   '["Everything in Free","Full messaging & networking","Business enquiries & quotations","Collaborations & city clubs","Standard AI assistant","Basic business analytics","Verified business eligibility","100 posts / month · 50 catalogue · 5 GB"]'::jsonb),
  ('max', 'max', 'Max', 'Maximum functionality for serious businesses',
   799, 7999, false, true, true, '500 / mo', '20 GB', 'BEST VALUE', 3, 2,
   '["Everything in Pro","Advanced business & lead analytics","Advanced AI access","Premium LMS & events","Priority business visibility","Higher quotation & collaboration limits","Unlimited posts & connections (fair use)","250 catalogue · 20 GB · 250 MB uploads"]'::jsonb)
on conflict (key) do update set
  code = excluded.code, name = excluded.name, tagline = excluded.tagline,
  monthly = excluded.monthly, yearly = excluded.yearly, popular = excluded.popular,
  is_public = excluded.is_public, active = excluded.active, ai_credits = excluded.ai_credits,
  storage = excluded.storage, badge_text = excluded.badge_text,
  grace_period_days = excluded.grace_period_days, sort_order = excluded.sort_order,
  highlights = excluded.highlights, updated_at = now();

-- Retire the old tiers (keep rows for historical subscriptions).
update public.subscription_plans
  set active = false, is_public = false, popular = false, updated_at = now()
  where key in ('starter', 'professional', 'business', 'enterprise');

-- Migrate existing subscribers to the new tiers (spec §24). Data is preserved;
-- only the plan_key label changes.
update public.user_subscriptions set plan_key = 'pro', updated_at = now()
  where plan_key in ('starter', 'professional');
update public.user_subscriptions set plan_key = 'max', updated_at = now()
  where plan_key in ('business', 'enterprise');

-- ---------------------------------------------------------------------------
-- 3. platform_features — the global feature registry (staff-editable).
-- ---------------------------------------------------------------------------
create table if not exists public.platform_features (
  feature_key     text primary key,
  name            text not null,
  description     text not null default '',
  category        text not null default 'general',
  global_enabled  boolean not null default true,   -- kill-switch across ALL plans
  is_metered      boolean not null default false,
  limit_unit      text,                            -- month | count | bytes | level | null(boolean)
  staff_editable  boolean not null default true,
  rollout_percent int not null default 100,
  sort_order      int not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

insert into public.platform_features (feature_key, name, category, is_metered, limit_unit, sort_order) values
  ('social.posts', 'Posts', 'social', true, 'month', 1),
  ('social.images_per_post', 'Images per post', 'social', true, 'count', 2),
  ('network.connections', 'Connections', 'network', true, 'month', 3),
  ('messages.direct', 'Direct messaging', 'messaging', false, null, 4),
  ('business.directory', 'Business directory', 'business', false, null, 5),
  ('business.enquiries', 'Business enquiries', 'business', false, null, 6),
  ('business.quotations', 'Quotations', 'business', true, 'month', 7),
  ('business.catalogue', 'Catalogue items', 'business', true, 'count', 8),
  ('business.analytics', 'Business analytics', 'analytics', false, null, 9),
  ('business.analytics.advanced', 'Advanced analytics', 'analytics', false, null, 10),
  ('collaborations', 'Collaborations', 'business', false, null, 11),
  ('city_clubs', 'City clubs', 'community', false, null, 12),
  ('events.standard', 'Standard events', 'events', false, null, 13),
  ('events.premium', 'Premium events', 'events', false, null, 14),
  ('lms.standard', 'Standard LMS', 'lms', false, null, 15),
  ('lms.premium', 'Premium LMS', 'lms', false, null, 16),
  ('ai_assistant', 'AI assistant', 'ai', true, 'month', 17),
  ('ai_assistant.advanced', 'Advanced AI', 'ai', false, null, 18),
  ('storage.bytes', 'Storage', 'storage', true, 'bytes', 19),
  ('upload.max_bytes', 'Max upload size', 'storage', false, 'bytes', 20),
  ('business.profiles', 'Business profiles', 'business', true, 'count', 21),
  ('verification.eligible', 'Verification eligibility', 'business', false, null, 22),
  ('support.priority', 'Priority support', 'support', false, null, 23),
  ('search.boost', 'Search visibility boost', 'discovery', false, 'level', 24)
on conflict (feature_key) do nothing;

-- ---------------------------------------------------------------------------
-- 4. plan_entitlements — per-plan feature config. limit_value = -1 → unlimited,
--    null → not applicable (boolean feature). enabled=false → denied.
-- ---------------------------------------------------------------------------
create table if not exists public.plan_entitlements (
  id          uuid primary key default gen_random_uuid(),
  plan_key    text not null references public.subscription_plans(key) on delete cascade,
  feature_key text not null references public.platform_features(feature_key) on delete cascade,
  enabled     boolean not null default true,
  limit_value bigint,
  limit_unit  text,
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (plan_key, feature_key)
);

insert into public.plan_entitlements (plan_key, feature_key, enabled, limit_value, limit_unit) values
  -- FREE
  ('free','social.posts',true,10,'month'),
  ('free','social.images_per_post',true,2,'count'),
  ('free','network.connections',true,10,'month'),
  ('free','messages.direct',false,null,null),
  ('free','business.directory',true,null,null),
  ('free','business.enquiries',false,null,null),
  ('free','business.quotations',false,0,'month'),
  ('free','business.catalogue',true,3,'count'),
  ('free','business.analytics',false,null,null),
  ('free','ai_assistant',false,0,'month'),
  ('free','storage.bytes',true,104857600,'bytes'),
  ('free','upload.max_bytes',true,5242880,'bytes'),
  ('free','business.profiles',true,1,'count'),
  ('free','events.standard',true,null,null),
  ('free','lms.standard',true,null,null),
  ('free','verification.eligible',false,null,null),
  ('free','support.priority',false,null,null),
  -- PRO
  ('pro','social.posts',true,100,'month'),
  ('pro','social.images_per_post',true,10,'count'),
  ('pro','network.connections',true,100,'month'),
  ('pro','messages.direct',true,null,null),
  ('pro','business.directory',true,null,null),
  ('pro','business.enquiries',true,null,null),
  ('pro','business.quotations',true,100,'month'),
  ('pro','business.catalogue',true,50,'count'),
  ('pro','business.analytics',true,null,null),
  ('pro','collaborations',true,null,null),
  ('pro','city_clubs',true,null,null),
  ('pro','events.standard',true,null,null),
  ('pro','lms.standard',true,null,null),
  ('pro','ai_assistant',true,100,'month'),
  ('pro','storage.bytes',true,5368709120,'bytes'),
  ('pro','upload.max_bytes',true,52428800,'bytes'),
  ('pro','business.profiles',true,1,'count'),
  ('pro','verification.eligible',true,null,null),
  ('pro','support.priority',true,null,null),
  ('pro','search.boost',true,1,'level'),
  -- MAX
  ('max','social.posts',true,-1,'month'),
  ('max','social.images_per_post',true,20,'count'),
  ('max','network.connections',true,-1,'month'),
  ('max','messages.direct',true,null,null),
  ('max','business.directory',true,null,null),
  ('max','business.enquiries',true,null,null),
  ('max','business.quotations',true,-1,'month'),
  ('max','business.catalogue',true,250,'count'),
  ('max','business.analytics',true,null,null),
  ('max','business.analytics.advanced',true,null,null),
  ('max','collaborations',true,null,null),
  ('max','city_clubs',true,null,null),
  ('max','events.standard',true,null,null),
  ('max','events.premium',true,null,null),
  ('max','lms.standard',true,null,null),
  ('max','lms.premium',true,null,null),
  ('max','ai_assistant',true,500,'month'),
  ('max','ai_assistant.advanced',true,null,null),
  ('max','storage.bytes',true,21474836480,'bytes'),
  ('max','upload.max_bytes',true,262144000,'bytes'),
  ('max','business.profiles',true,3,'count'),
  ('max','verification.eligible',true,null,null),
  ('max','support.priority',true,null,null),
  ('max','search.boost',true,2,'level')
on conflict (plan_key, feature_key) do nothing;

-- ---------------------------------------------------------------------------
-- 5. subscription_usage — metered usage per billing/calendar period.
-- ---------------------------------------------------------------------------
create table if not exists public.subscription_usage (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,
  feature_key  text not null,
  period_start timestamptz not null,
  period_end   timestamptz not null,
  usage_count  bigint not null default 0,
  usage_bytes  bigint not null default 0,
  updated_at   timestamptz not null default now(),
  unique (user_id, feature_key, period_start)
);
create index if not exists subscription_usage_lookup_idx
  on public.subscription_usage (user_id, feature_key, period_start, period_end);

-- ---------------------------------------------------------------------------
-- 6. user_entitlement_overrides — per-user custom limits (spec §8 overrides).
-- ---------------------------------------------------------------------------
create table if not exists public.user_entitlement_overrides (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  feature_key text not null references public.platform_features(feature_key) on delete cascade,
  enabled     boolean,
  limit_value bigint,
  reason      text not null default '',
  granted_by  uuid references public.profiles(id) on delete set null,
  expires_at  timestamptz,
  created_at  timestamptz not null default now(),
  unique (user_id, feature_key)
);

-- ---------------------------------------------------------------------------
-- 7. subscription_audit_logs — every config change (spec §22, mandatory).
-- ---------------------------------------------------------------------------
create table if not exists public.subscription_audit_logs (
  id            uuid primary key default gen_random_uuid(),
  actor_user_id uuid references public.profiles(id) on delete set null,
  action        text not null,
  entity_type   text not null,
  entity_id     text,
  before_value  jsonb,
  after_value   jsonb,
  reason        text not null default '',
  created_at    timestamptz not null default now()
);
create index if not exists subscription_audit_logs_created_idx
  on public.subscription_audit_logs (created_at desc);

-- ---------------------------------------------------------------------------
-- 8. RLS — plan config is public-read (needed for pricing + paywall), staff-write.
--    Usage / overrides / audit are owner-or-staff read, staff/service write.
-- ---------------------------------------------------------------------------
alter table public.platform_features         enable row level security;
alter table public.plan_entitlements         enable row level security;
alter table public.subscription_usage        enable row level security;
alter table public.user_entitlement_overrides enable row level security;
alter table public.subscription_audit_logs   enable row level security;

drop policy if exists p_features_read on public.platform_features;
create policy p_features_read on public.platform_features for select to anon, authenticated using (true);
drop policy if exists p_features_write on public.platform_features;
create policy p_features_write on public.platform_features for all to authenticated
  using (public.is_platform_staff()) with check (public.is_platform_staff());

drop policy if exists p_entitlements_read on public.plan_entitlements;
create policy p_entitlements_read on public.plan_entitlements for select to anon, authenticated using (true);
drop policy if exists p_entitlements_write on public.plan_entitlements;
create policy p_entitlements_write on public.plan_entitlements for all to authenticated
  using (public.is_platform_staff()) with check (public.is_platform_staff());

drop policy if exists p_usage_read on public.subscription_usage;
create policy p_usage_read on public.subscription_usage for select to authenticated
  using (user_id = auth.uid() or public.is_platform_staff());
drop policy if exists p_usage_write on public.subscription_usage;
create policy p_usage_write on public.subscription_usage for all to authenticated
  using (public.is_platform_staff()) with check (public.is_platform_staff());

drop policy if exists p_overrides_read on public.user_entitlement_overrides;
create policy p_overrides_read on public.user_entitlement_overrides for select to authenticated
  using (user_id = auth.uid() or public.is_platform_staff());
drop policy if exists p_overrides_write on public.user_entitlement_overrides;
create policy p_overrides_write on public.user_entitlement_overrides for all to authenticated
  using (public.is_platform_staff()) with check (public.is_platform_staff());

drop policy if exists p_sub_audit_read on public.subscription_audit_logs;
create policy p_sub_audit_read on public.subscription_audit_logs for select to authenticated
  using (public.is_platform_staff());

-- ---------------------------------------------------------------------------
-- 9. resolve_user_access(user) — the entitlement engine (spec §26).
--    Priority: comp access → active subscription → free. Legacy plan keys are
--    normalized to free/pro/max. Applies global kill-switch, per-user overrides
--    and current-period usage. SECURITY DEFINER so it reads config past RLS.
-- ---------------------------------------------------------------------------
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
begin
  if p_user_id is not null then
    -- 1. Complimentary access (highest, after any system override).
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
      -- 2. Active subscription.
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
  end if;

  -- Normalize any legacy / null plan key to free/pro/max.
  v_plan := case
    when v_plan in ('starter','professional','pro') then 'pro'
    when v_plan in ('business','enterprise','max') then 'max'
    else 'free'
  end;

  -- Build the entitlement map: plan config ∩ global flag, with overrides + usage.
  select coalesce(jsonb_object_agg(pe.feature_key, jsonb_strip_nulls(jsonb_build_object(
      'enabled', (pe.enabled and coalesce(pf.global_enabled, true) and coalesce(ov.enabled, true)),
      'limit',   coalesce(ov.limit_value, pe.limit_value),
      'unit',    pe.limit_unit,
      'used',    u.used,
      'remaining', case
                     when coalesce(ov.limit_value, pe.limit_value) is null then null
                     when coalesce(ov.limit_value, pe.limit_value) < 0 then null   -- unlimited
                     else greatest(0, coalesce(ov.limit_value, pe.limit_value) - coalesce(u.used, 0))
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
  where pe.plan_key = v_plan;

  return jsonb_build_object(
    'planCode', v_plan,
    'source', v_source,
    'subscriptionStatus', v_status,
    'billingCycle', v_cycle,
    'autoPayEnabled', v_autopay,
    'currentPeriodEnd', v_period_end,
    'nextChargeAt', v_next,
    'entitlements', v_ent
  );
end;
$$;

grant execute on function public.resolve_user_access(uuid) to anon, authenticated;
