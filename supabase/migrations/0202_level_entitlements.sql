-- Feature flags move from plans to member levels.
--
-- The entitlement engine was built when the platform sold free/pro/max. Those
-- plans are gone, so `effective_entitlement` resolved every member to 'free'
-- and the whole matrix had collapsed to one column. The axis that actually
-- exists now is the Uniklife level on profiles.uniklife_journey -- boss, ubm,
-- msgb, sip, vkm -- so that is what entitlements are keyed on from here.
--
-- Three things happen below.
--
--  1. `level_entitlements` replaces `plan_entitlements` as the source of truth.
--     The old table is left in place, untouched: it is the rollback, and
--     nothing reads it once the function below stops looking.
--
--  2. The registry is pruned to the features something in the product really
--     enforces. Forty-one flags were listed in admin and roughly half were
--     never read by any trigger, edge function or screen -- an admin toggling
--     `support.priority` was changing nothing at all. Pruned rows are copied to
--     `platform_features_retired` first, so this is reversible.
--
--  3. The five levels are seeded across the surviving features, with the post
--     limits the levels are meant to express: a BOSS gets a small monthly post
--     allowance and the two basic post kinds, and each step up widens both
--     until VKM is unlimited.
--
-- Enforcement mode is untouched (still `off`), so this changes what admins see
-- and what the matrix says, not what any member is suddenly blocked from.

begin;

-- 1. The level matrix ------------------------------------------------------

create table if not exists public.level_entitlements (
  id          uuid primary key default gen_random_uuid(),
  level_key   text not null check (level_key in ('boss','ubm','msgb','sip','vkm')),
  feature_key text not null references public.platform_features(feature_key) on delete cascade,
  enabled     boolean not null default true,
  -- null = boolean feature, -1 = unlimited, >= 0 = the cap.
  limit_value bigint,
  limit_unit  text,
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (level_key, feature_key)
);

create index if not exists level_entitlements_feature_idx
  on public.level_entitlements (feature_key);

alter table public.level_entitlements enable row level security;

drop policy if exists level_entitlements_read on public.level_entitlements;
create policy level_entitlements_read on public.level_entitlements
  for select to authenticated using (true);

drop policy if exists level_entitlements_admin on public.level_entitlements;
create policy level_entitlements_admin on public.level_entitlements
  for all to authenticated
  using (public.is_platform_staff()) with check (public.is_platform_staff());

-- Same audit trail the plan matrix had: who changed which limit, and to what.
-- The function reads its fields through jsonb precisely so it can serve a table
-- with no plan_key.
drop trigger if exists trg_audit_level_entitlements on public.level_entitlements;
create trigger trg_audit_level_entitlements
  after insert or update or delete on public.level_entitlements
  for each row execute function public.tg_audit_entitlement_change();

-- 2. Prune the registry to what is actually enforced ------------------------

create table if not exists public.platform_features_retired
  (like public.platform_features including all);

insert into public.platform_features_retired
select * from public.platform_features
 where feature_key not in (
   -- consumed by a DB trigger
   'social.posts','post.update','post.question','post.achievement','post.poll',
   'post.media.image','post.media.video','post.media.doc',
   'comments.create','messages.direct','network.connections','communities.create',
   'events.create','events.register','business.profiles','business.catalogue',
   -- consumed by an edge function (ai-gateway, storage)
   'ai_assistant','storage.bytes','upload.max_bytes',
   -- read by the apps as section kill-switches
   'surface.products','surface.requirements','surface.learning','product.create'
 )
on conflict (feature_key) do nothing;

delete from public.platform_features
 where feature_key in (select feature_key from public.platform_features_retired);

-- 3. Seed the five levels ---------------------------------------------------

-- Boolean features every level gets. Listed rather than defaulted so that a
-- feature added later is deliberately granted, not silently switched on.
insert into public.level_entitlements (level_key, feature_key, enabled, limit_value, limit_unit)
select lvl, f, true, null, null
  from unnest(array['boss','ubm','msgb','sip','vkm']) lvl
 cross join unnest(array[
   'post.update','post.question','post.media.image',
   'comments.create','messages.direct','events.register',
   'surface.products','surface.requirements','surface.learning'
 ]) f
on conflict (level_key, feature_key) do nothing;

-- Post kinds and media that open up as a member climbs.
insert into public.level_entitlements (level_key, feature_key, enabled)
values
  ('boss','post.achievement', false), ('ubm','post.achievement', true),
  ('msgb','post.achievement', true), ('sip','post.achievement', true),
  ('vkm','post.achievement', true),

  ('boss','post.poll', false), ('ubm','post.poll', false),
  ('msgb','post.poll', true), ('sip','post.poll', true), ('vkm','post.poll', true),

  ('boss','post.media.doc', false), ('ubm','post.media.doc', true),
  ('msgb','post.media.doc', true), ('sip','post.media.doc', true),
  ('vkm','post.media.doc', true),

  ('boss','post.media.video', false), ('ubm','post.media.video', false),
  ('msgb','post.media.video', true), ('sip','post.media.video', true),
  ('vkm','post.media.video', true),

  -- Products are staff-gated everywhere today; the level rows exist so the
  -- matrix is complete, but the global kill-switch still has the last word.
  ('boss','product.create', false), ('ubm','product.create', false),
  ('msgb','product.create', true), ('sip','product.create', true),
  ('vkm','product.create', true)
on conflict (level_key, feature_key) do nothing;

-- Metered features. -1 means unlimited; the unit must match the registry or
-- usage is counted against a period nobody reads.
insert into public.level_entitlements (level_key, feature_key, enabled, limit_value, limit_unit)
values
  -- Monthly posts: the headline restriction.
  ('boss','social.posts', true,   10, 'month'),
  ('ubm','social.posts',  true,   30, 'month'),
  ('msgb','social.posts', true,   60, 'month'),
  ('sip','social.posts',  true,  150, 'month'),
  ('vkm','social.posts',  true,   -1, 'month'),

  ('boss','network.connections', true,  20, 'month'),
  ('ubm','network.connections',  true,  50, 'month'),
  ('msgb','network.connections', true, 100, 'month'),
  ('sip','network.connections',  true, 250, 'month'),
  ('vkm','network.connections',  true,  -1, 'month'),

  ('boss','communities.create', false,  0, 'count'),
  ('ubm','communities.create',  true,   1, 'count'),
  ('msgb','communities.create', true,   3, 'count'),
  ('sip','communities.create',  true,   5, 'count'),
  ('vkm','communities.create',  true,  -1, 'count'),

  ('boss','events.create', false,  0, 'month'),
  ('ubm','events.create',  true,   1, 'month'),
  ('msgb','events.create', true,   3, 'month'),
  ('sip','events.create',  true,  10, 'month'),
  ('vkm','events.create',  true,  -1, 'month'),

  ('boss','business.profiles', true,  1, 'count'),
  ('ubm','business.profiles',  true,  2, 'count'),
  ('msgb','business.profiles', true,  3, 'count'),
  ('sip','business.profiles',  true,  5, 'count'),
  ('vkm','business.profiles',  true, -1, 'count'),

  ('boss','business.catalogue', true,  10, 'count'),
  ('ubm','business.catalogue',  true,  25, 'count'),
  ('msgb','business.catalogue', true,  50, 'count'),
  ('sip','business.catalogue',  true, 100, 'count'),
  ('vkm','business.catalogue',  true,  -1, 'count'),

  ('boss','ai_assistant', true,  20, 'month'),
  ('ubm','ai_assistant',  true,  50, 'month'),
  ('msgb','ai_assistant', true, 100, 'month'),
  ('sip','ai_assistant',  true, 250, 'month'),
  ('vkm','ai_assistant',  true,  -1, 'month'),

  -- Bytes, so the numbers are large on purpose: 1 GiB ... unlimited.
  ('boss','storage.bytes', true,  1073741824, 'bytes'),
  ('ubm','storage.bytes',  true,  3221225472, 'bytes'),
  ('msgb','storage.bytes', true,  5368709120, 'bytes'),
  ('sip','storage.bytes',  true, 10737418240, 'bytes'),
  ('vkm','storage.bytes',  true,          -1, 'bytes'),

  -- Per-file ceiling, not an accumulating meter.
  ('boss','upload.max_bytes', true,  26214400, 'bytes'),
  ('ubm','upload.max_bytes',  true,  52428800, 'bytes'),
  ('msgb','upload.max_bytes', true, 104857600, 'bytes'),
  ('sip','upload.max_bytes',  true, 209715200, 'bytes'),
  ('vkm','upload.max_bytes',  true, 209715200, 'bytes')
on conflict (level_key, feature_key) do nothing;

-- 4. Resolve entitlements by level instead of by plan -----------------------

create or replace function public.effective_entitlement(p_user_id uuid, p_feature text)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  v_level   text := 'boss';
  v_enabled boolean;
  v_limit   bigint;
  v_unit    text;
  v_used    bigint := 0;
  v_ps      timestamptz;
  v_pe      timestamptz;
  v_live    bigint;
begin
  if p_user_id is not null then
    v_level := public.member_level(p_user_id);
  end if;

  -- Level config, global kill-switch and per-user override, in one read. The
  -- override table is keyed on the member, not the plan, so it carries over
  -- from the plan era unchanged.
  select (le.enabled and coalesce(pf.global_enabled, true) and coalesce(ov.enabled, true)),
         coalesce(ov.limit_value, le.limit_value),
         le.limit_unit
    into v_enabled, v_limit, v_unit
    from public.level_entitlements le
    left join public.platform_features pf on pf.feature_key = le.feature_key
    left join public.user_entitlement_overrides ov
      on ov.user_id = p_user_id and ov.feature_key = le.feature_key
     and (ov.expires_at is null or ov.expires_at > now())
   where le.level_key = v_level and le.feature_key = p_feature
   limit 1;

  -- A feature with no row for this level is simply not granted.
  if not found then
    return jsonb_build_object('level', v_level, 'plan', v_level, 'feature', p_feature,
                              'configured', false, 'enabled', false,
                              'limit', null, 'unit', null,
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
    'level', v_level,
    -- Kept so existing callers that read `plan` keep rendering something true
    -- rather than the string 'free'. New code should read `level`.
    'plan', v_level,
    'feature', p_feature,
    'configured', true,
    'enabled', coalesce(v_enabled, false),
    'limit', v_limit,
    'unit', v_unit,
    'used', v_used,
    'unlimited', (v_limit is not null and v_limit < 0),
    'remaining', case
                   when v_limit is null then null
                   when v_limit < 0 then null
                   else greatest(0, v_limit - v_used)
                 end
  );
end;
$function$;

commit;
