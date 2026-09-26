-- ============================================================================
--  0108_entitlement_enforcement.sql — make the plan matrix actually bite.
--
--  0052 built the whole entitlement model — platform_features, plan_entitlements,
--  subscription_usage, per-user overrides, resolve_user_access() — and seeded it
--  with a real policy (free = 10 posts/month, 3 catalogue items, 1 business
--  profile). None of it has ever been enforced: nothing writes subscription_usage,
--  so `used` and `remaining` come back null for every user, and the INSERT
--  policies on posts/rfqs/products/events check ownership and nothing else. A
--  free account can post ten thousand times.
--
--  This migration closes that loop:
--
--   1. Feature keys for the actions the plan matrix talks about but the registry
--      never named — creating an RFQ, creating an event, registering for one.
--   2. `consume_entitlement()` — the single choke point. Resolves plan → limit →
--      usage, records consumption, and denies when the cap is hit.
--   3. BEFORE INSERT triggers on posts, rfqs, products, events, businesses and
--      quotes that call it, so limits hold regardless of which client is talking
--      to PostgREST.
--   4. A platform enforcement mode — off | warn | hard — read from
--      system_settings.entitlements. It ships as **warn**: every denial is
--      recorded in entitlement_denials and returned to the caller, but the write
--      still succeeds. Flip to `hard` from the admin panel once the denial log
--      looks right. Turning limits on for a live platform without this step
--      locks out whoever is already over the cap.
--
--  Two rules keep enforcement from firing where it shouldn't: service-role
--  callers (imports, webhooks, back-office jobs) and platform staff are never
--  metered, unless a caller explicitly asks for it via p_force — which is how
--  the AI gateway meters a user's credits while running as service role.
-- ============================================================================

/* ---- 1. Feature registry: name the actions the matrix was missing -------- */

insert into public.platform_features (feature_key, name, description, category, is_metered, limit_unit, sort_order) values
  ('rfq.create',      'Post a requirement', 'Raise an RFQ that suppliers can quote on', 'business', true,  'month', 25),
  ('events.create',   'Create events',      'Host an event on the platform',            'events',   true,  'month', 26),
  ('events.register', 'Register for events','RSVP to events hosted by others',          'events',   false, null,    27)
on conflict (feature_key) do nothing;

/* ---- 2. Plan matrix for the new keys ------------------------------------
   Free can browse and register but not host, and can read requirements but not
   raise them — the shape asked for. Everything stays staff-editable afterwards.
------------------------------------------------------------------------- */

insert into public.plan_entitlements (plan_key, feature_key, enabled, limit_value, limit_unit) values
  ('free', 'rfq.create',      false, 0,  'month'),
  ('free', 'events.create',   false, 0,  'month'),
  ('free', 'events.register', true,  null, null),
  ('pro',  'rfq.create',      true,  50, 'month'),
  ('pro',  'events.create',   true,  5,  'month'),
  ('pro',  'events.register', true,  null, null),
  ('max',  'rfq.create',      true,  -1, 'month'),
  ('max',  'events.create',   true,  -1, 'month'),
  ('max',  'events.register', true,  null, null)
on conflict (plan_key, feature_key) do nothing;

-- Free keeps direct messaging: taking a feature away from existing accounts to
-- create upgrade pressure costs more in churn and support than it earns.
update public.plan_entitlements
   set enabled = true, updated_at = now()
 where plan_key = 'free' and feature_key = 'messages.direct';

/* ---- 3. Enforcement mode ------------------------------------------------- */

insert into public.system_settings (key, value)
values ('entitlements', '{"mode":"warn","updatedAt":null}'::jsonb)
on conflict (key) do nothing;

-- Clients need to read the mode to explain themselves ("you are over the limit,
-- but we are not blocking yet"). It is a policy switch, not a secret.
drop policy if exists p_system_settings_entitlements_read on public.system_settings;
create policy p_system_settings_entitlements_read on public.system_settings
  for select using (key = 'entitlements');

/* ---- 4. Denial log ------------------------------------------------------
   In warn mode this is the whole point: it tells you who *would* have been
   blocked, so the switch to `hard` is an informed decision rather than a guess.
------------------------------------------------------------------------- */

create table if not exists public.entitlement_denials (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references public.profiles(id) on delete cascade,
  feature_key  text not null,
  plan_key     text not null,
  limit_value  bigint,
  used_value   bigint,
  amount       bigint not null default 1,
  mode         text not null,
  enforced     boolean not null default false,
  created_at   timestamptz not null default now()
);
create index if not exists entitlement_denials_recent_idx
  on public.entitlement_denials (created_at desc);
create index if not exists entitlement_denials_feature_idx
  on public.entitlement_denials (feature_key, created_at desc);

alter table public.entitlement_denials enable row level security;
drop policy if exists p_denials_read on public.entitlement_denials;
create policy p_denials_read on public.entitlement_denials for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_platform_staff()));

-- Read-only to clients; every write goes through consume_entitlement().
grant select on public.entitlement_denials to authenticated;

/* ---- 5. Period + live-count helpers -------------------------------------
   Two kinds of limit need two kinds of counting:

     · `month` — consumption inside a calendar month, held in subscription_usage
       and reset by the period rolling over. Posting and deleting still burns
       the allowance, which is what stops a delete-and-repost loop.
     · `count` — how many things you *have* right now, counted live from the
       owning table. Deleting a product frees the slot, which is what a user
       expects from "3 catalogue items" as opposed to "3 per month".
------------------------------------------------------------------------- */

create or replace function public.entitlement_period(p_unit text)
returns table (period_start timestamptz, period_end timestamptz)
language sql
stable
as $$
  select date_trunc('month', now()), date_trunc('month', now()) + interval '1 month';
$$;

create or replace function public.entitlement_live_count(p_user_id uuid, p_feature text)
returns bigint
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_n bigint;
begin
  if p_user_id is null then return 0; end if;

  case p_feature
    when 'business.catalogue' then
      select count(*) into v_n
        from public.products p
        join public.businesses b on b.id = p.business_id
       where b.owner_id = p_user_id and p.deleted_at is null;
    when 'business.profiles' then
      select count(*) into v_n
        from public.businesses where owner_id = p_user_id;
    else
      return null;   -- not a live-counted feature
  end case;

  return coalesce(v_n, 0);
end;
$$;

/* ---- 6. The enforcement mode reader -------------------------------------- */

create or replace function public.entitlement_mode()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(nullif(value->>'mode', ''), 'warn')
    from public.system_settings where key = 'entitlements';
$$;

/* ---- 7. effective_entitlement — one feature, fully resolved --------------
   Mirrors resolve_user_access()'s precedence exactly (comp → subscription →
   free, global kill-switch, per-user override) but for a single key, because a
   trigger firing on every insert must not rebuild the whole map.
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
  end if;

  v_plan := case
    when v_plan in ('starter','professional','pro') then 'pro'
    when v_plan in ('business','enterprise','max')  then 'max'
    else 'free'
  end;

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

/* ---- 8. check_entitlement — read-only "may I?" for the UI ---------------- */

create or replace function public.check_entitlement(
  p_feature text,
  p_amount  bigint default 1,
  p_user_id uuid default auth.uid()
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ent  jsonb := public.effective_entitlement(p_user_id, p_feature);
  v_lim  bigint := nullif(v_ent->>'limit', '')::bigint;
  v_used bigint := coalesce(nullif(v_ent->>'used', '')::bigint, 0);
  v_ok   boolean := true;
  v_why  text := null;
begin
  if not (v_ent->>'enabled')::boolean then
    v_ok := false; v_why := 'not_in_plan';
  elsif v_lim is not null and v_lim >= 0 and (v_used + greatest(p_amount, 0)) > v_lim then
    v_ok := false; v_why := 'limit_reached';
  end if;

  return v_ent || jsonb_build_object('allowed', v_ok, 'reason', v_why, 'mode', public.entitlement_mode());
end;
$$;

grant execute on function public.check_entitlement(text, bigint, uuid) to authenticated;

/* ---- 9. consume_entitlement — the choke point ----------------------------
   Every gated write funnels through here. Returns the resolved entitlement with
   `allowed`; raises 42501 (→ HTTP 403) when the mode is `hard` and the answer
   is no. In `warn` it records the denial and lets the write through.
------------------------------------------------------------------------- */

create or replace function public.consume_entitlement(
  p_feature text,
  p_amount  bigint default 1,
  p_user_id uuid default auth.uid(),
  p_force   boolean default false
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_mode  text := public.entitlement_mode();
  v_chk   jsonb;
  v_unit  text;
  v_ps    timestamptz;
  v_pe    timestamptz;
  v_msg   text;
begin
  -- Back-office callers are never metered. Imports, payment webhooks and admin
  -- tooling all run as service_role, and blocking them would break the platform
  -- rather than the user. p_force overrides this for callers that legitimately
  -- act on a user's behalf — the AI gateway metering credits, for instance.
  if p_user_id is null then return jsonb_build_object('allowed', true, 'reason', 'no_user'); end if;
  if not p_force then
    if (select auth.role()) = 'service_role' then return jsonb_build_object('allowed', true, 'reason', 'service_role'); end if;
    if public.is_platform_staff() then return jsonb_build_object('allowed', true, 'reason', 'staff'); end if;
  end if;
  if v_mode = 'off' then return jsonb_build_object('allowed', true, 'reason', 'enforcement_off'); end if;

  v_chk := public.check_entitlement(p_feature, p_amount, p_user_id);

  if not (v_chk->>'allowed')::boolean then
    insert into public.entitlement_denials (user_id, feature_key, plan_key, limit_value, used_value, amount, mode, enforced)
    values (p_user_id, p_feature, v_chk->>'plan', nullif(v_chk->>'limit','')::bigint,
            nullif(v_chk->>'used','')::bigint, p_amount, v_mode, v_mode = 'hard');

    if v_mode = 'hard' then
      v_msg := case
        when v_chk->>'reason' = 'not_in_plan'
          then format('%s is not included on the %s plan.', p_feature, v_chk->>'plan')
        else format('You have used all %s of your %s allowance on the %s plan.',
                    v_chk->>'limit', p_feature, v_chk->>'plan')
      end;
      raise exception using
        errcode = '42501',
        message = v_msg,
        detail  = v_chk::text,
        hint    = 'upgrade_required';
    end if;
    -- warn mode: fall through and still record the usage below, so the counter
    -- reflects reality when the switch is flipped.
  end if;

  -- Only period-metered features accumulate; live-counted ones (catalogue,
  -- business profiles) are derived from the owning table and must not double-count.
  v_unit := v_chk->>'unit';
  if v_unit is not null and public.entitlement_live_count(p_user_id, p_feature) is null then
    select period_start, period_end into v_ps, v_pe from public.entitlement_period(v_unit);
    insert into public.subscription_usage (user_id, feature_key, period_start, period_end, usage_count, usage_bytes, updated_at)
    values (p_user_id, p_feature, v_ps, v_pe,
            case when v_unit = 'bytes' then 0 else greatest(p_amount, 0) end,
            case when v_unit = 'bytes' then greatest(p_amount, 0) else 0 end,
            now())
    -- The conflict target is referenced by bare table name; schema-qualifying it
    -- inside DO UPDATE is not valid syntax.
    on conflict (user_id, feature_key, period_start) do update
      set usage_count = subscription_usage.usage_count + excluded.usage_count,
          usage_bytes = subscription_usage.usage_bytes + excluded.usage_bytes,
          period_end  = excluded.period_end,
          updated_at  = now();
  end if;

  return v_chk;
end;
$$;

revoke all on function public.consume_entitlement(text, bigint, uuid, boolean) from public, anon;
grant execute on function public.consume_entitlement(text, bigint, uuid, boolean) to authenticated, service_role;

/* ---- 10. Triggers: the gated writes -------------------------------------- */

create or replace function public.tg_entitle_post()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.consume_entitlement('social.posts', 1, new.author_id);
  return new;
end; $$;

create or replace function public.tg_entitle_rfq()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.consume_entitlement('rfq.create', 1, new.buyer_id);
  return new;
end; $$;

create or replace function public.tg_entitle_product()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_owner uuid;
begin
  select owner_id into v_owner from public.businesses where id = new.business_id;
  perform public.consume_entitlement('business.catalogue', 1, v_owner);
  return new;
end; $$;

create or replace function public.tg_entitle_event()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Community events are governed by community admin rights, not a personal plan.
  if new.community_id is null then
    perform public.consume_entitlement('events.create', 1, new.host_id);
  end if;
  return new;
end; $$;

create or replace function public.tg_entitle_business()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.consume_entitlement('business.profiles', 1, new.owner_id);
  return new;
end; $$;

create or replace function public.tg_entitle_quote()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.consume_entitlement('business.quotations', 1, new.from_user_id);
  return new;
end; $$;

create or replace function public.tg_entitle_event_registration()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.consume_entitlement('events.register', 1, new.user_id);
  return new;
end; $$;

drop trigger if exists trg_entitle_post on public.posts;
create trigger trg_entitle_post before insert on public.posts
  for each row execute function public.tg_entitle_post();

drop trigger if exists trg_entitle_rfq on public.rfqs;
create trigger trg_entitle_rfq before insert on public.rfqs
  for each row execute function public.tg_entitle_rfq();

drop trigger if exists trg_entitle_product on public.products;
create trigger trg_entitle_product before insert on public.products
  for each row execute function public.tg_entitle_product();

drop trigger if exists trg_entitle_event on public.events;
create trigger trg_entitle_event before insert on public.events
  for each row execute function public.tg_entitle_event();

drop trigger if exists trg_entitle_business on public.businesses;
create trigger trg_entitle_business before insert on public.businesses
  for each row execute function public.tg_entitle_business();

drop trigger if exists trg_entitle_quote on public.quotes;
create trigger trg_entitle_quote before insert on public.quotes
  for each row execute function public.tg_entitle_quote();

drop trigger if exists trg_entitle_event_registration on public.event_registrations;
create trigger trg_entitle_event_registration before insert on public.event_registrations
  for each row execute function public.tg_entitle_event_registration();

/* ---- 11. resolve_user_access(): fold in live counts ----------------------
   The client map now agrees with what the triggers enforce. Same signature and
   return type, so every existing caller keeps working.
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
  end if;

  v_plan := case
    when v_plan in ('starter','professional','pro') then 'pro'
    when v_plan in ('business','enterprise','max') then 'max'
    else 'free'
  end;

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

/* ---- 12. Backfill this period's usage -----------------------------------
   Without this, warn mode under-reports on day one: everyone looks like they
   have their full allowance because nothing has ever been counted.
------------------------------------------------------------------------- */

insert into public.subscription_usage (user_id, feature_key, period_start, period_end, usage_count)
select p.author_id, 'social.posts', date_trunc('month', now()), date_trunc('month', now()) + interval '1 month', count(*)
  from public.posts p
 where p.author_id is not null
   and p.created_at >= date_trunc('month', now())
   and p.deleted_at is null
 group by p.author_id
on conflict (user_id, feature_key, period_start) do update
  set usage_count = excluded.usage_count, updated_at = now();

insert into public.subscription_usage (user_id, feature_key, period_start, period_end, usage_count)
select r.buyer_id, 'rfq.create', date_trunc('month', now()), date_trunc('month', now()) + interval '1 month', count(*)
  from public.rfqs r
 where r.buyer_id is not null
   and r.created_at >= date_trunc('month', now())
   and r.deleted_at is null
 group by r.buyer_id
on conflict (user_id, feature_key, period_start) do update
  set usage_count = excluded.usage_count, updated_at = now();

insert into public.subscription_usage (user_id, feature_key, period_start, period_end, usage_count)
select e.host_id, 'events.create', date_trunc('month', now()), date_trunc('month', now()) + interval '1 month', count(*)
  from public.events e
 where e.host_id is not null
   and e.community_id is null
   and e.created_at >= date_trunc('month', now())
 group by e.host_id
on conflict (user_id, feature_key, period_start) do update
  set usage_count = excluded.usage_count, updated_at = now();

insert into public.subscription_usage (user_id, feature_key, period_start, period_end, usage_count)
select q.from_user_id, 'business.quotations', date_trunc('month', now()), date_trunc('month', now()) + interval '1 month', count(*)
  from public.quotes q
 where q.from_user_id is not null
   and q.created_at >= date_trunc('month', now())
 group by q.from_user_id
on conflict (user_id, feature_key, period_start) do update
  set usage_count = excluded.usage_count, updated_at = now();

/* ---- 13. Keep the pricing page honest -----------------------------------
   subscription_plans.ai_credits is the string customers read ("100 / mo") while
   plan_entitlements.ai_assistant is the number that gets enforced. They were
   free to disagree; now the string is derived from the number.
------------------------------------------------------------------------- */

create or replace function public.tg_sync_ai_credits_label()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.feature_key = 'ai_assistant' then
    update public.subscription_plans
       set ai_credits = case
             when not new.enabled or coalesce(new.limit_value, 0) = 0 then '0'
             when new.limit_value < 0 then 'Unlimited'
             else to_char(new.limit_value, 'FM999,999,999') || ' / mo'
           end,
           updated_at = now()
     where key = new.plan_key;
  end if;
  return new;
end; $$;

drop trigger if exists trg_sync_ai_credits_label on public.plan_entitlements;
create trigger trg_sync_ai_credits_label after insert or update on public.plan_entitlements
  for each row execute function public.tg_sync_ai_credits_label();

-- Apply once so the existing rows agree today.
update public.plan_entitlements set updated_at = now() where feature_key = 'ai_assistant';

/* ---- 14. Audit every matrix change --------------------------------------- */

create or replace function public.tg_audit_entitlement_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_before jsonb;
  v_after  jsonb;
  v_id     text;
begin
  -- NEW is unassigned on DELETE and OLD on INSERT; touching the wrong one raises
  -- "record is not assigned yet", so each branch only reads what exists.
  if tg_op <> 'INSERT' then v_before := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_after  := to_jsonb(new); end if;

  -- Field access goes through jsonb rather than `new.plan_key`, because this one
  -- function serves two tables with different shapes — plan_entitlements has a
  -- plan_key and platform_features does not, and a direct reference to a field
  -- the row type lacks fails at execution even on the untaken branch.
  v_id := coalesce(
    nullif(concat_ws(':', (coalesce(v_after, v_before))->>'plan_key',
                          (coalesce(v_after, v_before))->>'feature_key'), ''),
    'unknown');

  insert into public.subscription_audit_logs (actor_user_id, action, entity_type, entity_id, before_value, after_value)
  values (auth.uid(), lower(tg_op), tg_table_name, v_id, v_before, v_after);

  return null;   -- AFTER trigger: the return value is discarded.
end; $$;

drop trigger if exists trg_audit_plan_entitlements on public.plan_entitlements;
create trigger trg_audit_plan_entitlements after insert or update or delete on public.plan_entitlements
  for each row execute function public.tg_audit_entitlement_change();

drop trigger if exists trg_audit_platform_features on public.platform_features;
create trigger trg_audit_platform_features after insert or update or delete on public.platform_features
  for each row execute function public.tg_audit_entitlement_change();

/* ---- 15. Staff dashboard reads ------------------------------------------- */

create or replace function public.entitlement_denial_summary(p_days int default 7)
returns table (feature_key text, plan_key text, denials bigint, users bigint, enforced bigint)
language sql
stable
security definer
set search_path = public
as $$
  select d.feature_key, d.plan_key, count(*)::bigint,
         count(distinct d.user_id)::bigint,
         count(*) filter (where d.enforced)::bigint
    from public.entitlement_denials d
   where d.created_at > now() - make_interval(days => greatest(p_days, 1))
     and public.is_platform_staff()
   group by d.feature_key, d.plan_key
   order by count(*) desc;
$$;

grant execute on function public.entitlement_denial_summary(int) to authenticated;
