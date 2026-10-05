-- ============================================================================
-- 0281 — Online enrolment payments (Razorpay / Cashfree / Instamojo) + the
--        ordered level ladder + persistent direct-referrer attribution.
--
--  Spec: docs/enrol-payments.md. In short:
--
--   A. payment_settings — singleton holding which gateway is switched on.
--      Secrets never live here; they are Supabase function secrets.
--   B. purchase_requests gains the gateway columns and a new state,
--      'awaiting_payment' (a gateway order exists, money not yet seen), plus
--      the method 'gateway'. Unique on (gateway, gateway_order_id).
--   C. payment_events — every webhook delivery, verified or not, deduped on
--      (gateway, event_id).
--   D. buyer_referrals — first-touch referrer. The first confirmed sale that
--      carries a valid partner code pins that partner to the buyer; every later
--      level credits the same partner even when the browser forgot the link.
--      Only ever ONE commission row per sale, for that direct partner. No
--      uplines (Direct Selling Rules 2021).
--   E. Ladder: BOSS → UBM → MSGB → SIP → VKM, one step at a time, full price.
--      enrol_level_check() returns null | 'already_owned' | 'not_next_level';
--      request_purchase and the checkout both use it.
--   F. Gateway path (service role only): enrol_create_request() makes the
--      awaiting_payment row from the DB price; enrol_gateway_confirm() checks
--      the amount and reuses _purchase_confirm (method 'gateway', ref = the
--      gateway payment id). Idempotent on the order id.
--   G. Fix: purchases now pass the special-programme group gate
--      (course_audience_block), not only the level gate.
--
--  Everyone holds a level (0195 defaults it to 'boss'), so "owning" BOSS cannot
--  be read from the level alone. BOSS counts as owned when the member's level
--  is above it, when a paid BOSS purchase exists, or when
--  payment_settings.boss_owned_by_default is on (switch it on if every existing
--  member is treated as having BOSS already).
-- ============================================================================

-- ------------------------------------------------------- A. settings -------

create table if not exists public.payment_settings (
  id                    boolean primary key default true check (id),
  active_gateway        text check (active_gateway is null or active_gateway in ('razorpay', 'cashfree', 'instamojo')),
  boss_owned_by_default boolean not null default false,
  updated_at            timestamptz not null default now(),
  updated_by            uuid references public.profiles(id) on delete set null
);
insert into public.payment_settings (id) values (true) on conflict (id) do nothing;

alter table public.payment_settings enable row level security;
-- Service role only (admin-ops reads/writes it). Take back the default grants.
revoke all on public.payment_settings from anon, authenticated;

comment on table public.payment_settings is
  'Singleton (0281). active_gateway = the one gateway enrol-checkout uses; null = online enrolment off. Secrets are function secrets, never here.';

-- ------------------------------------------------- B. purchase_requests ----

alter table public.purchase_requests
  add column if not exists gateway            text check (gateway is null or gateway in ('razorpay', 'cashfree', 'instamojo')),
  add column if not exists gateway_order_id   text,
  add column if not exists gateway_payment_id text,
  add column if not exists amount_paise       bigint check (amount_paise is null or amount_paise >= 0),
  add column if not exists paid_at            timestamptz,
  add column if not exists gateway_link_id    text,
  add column if not exists event_order_id     uuid references public.event_orders(id) on delete set null;

do $$
declare c record;
begin
  for c in
    select conname, pg_get_constraintdef(oid) def from pg_constraint
     where conrelid = 'public.purchase_requests'::regclass and contype = 'c'
  loop
    if c.def ilike '%status%pending%paid%' or c.def ilike '%payment_method%upi%'
       or c.def ilike '%kind%level%course%' then
      execute format('alter table public.purchase_requests drop constraint %I', c.conname);
    end if;
  end loop;
end $$;

alter table public.purchase_requests
  add constraint purchase_requests_status_check
  check (status in ('pending', 'awaiting_payment', 'paid', 'cancelled', 'rejected', 'refunded'));
alter table public.purchase_requests
  add constraint purchase_requests_payment_method_check
  check (payment_method is null or payment_method in ('upi', 'bank', 'cash', 'card', 'other', 'gateway'));

-- Paid event tickets ride the same checkout (kind 'event' → event_orders).
alter table public.purchase_requests
  add constraint purchase_requests_kind_check check (kind in ('level', 'course', 'event'));
alter table public.purchase_requests
  add constraint purchase_request_target check (
    (kind = 'level'  and level is not null) or
    (kind = 'course' and course_id is not null) or
    (kind = 'event'  and event_order_id is not null)
  );

-- A checkout can carry both an order (in-page SDK) and a payment link.
create unique index if not exists uq_purchase_gateway_link
  on public.purchase_requests (gateway, gateway_link_id)
  where gateway_link_id is not null;

create unique index if not exists uq_purchase_gateway_order
  on public.purchase_requests (gateway, gateway_order_id)
  where gateway_order_id is not null;

-- ---------------------------------------------------- C. payment_events ----

create table if not exists public.payment_events (
  id                 uuid primary key default gen_random_uuid(),
  gateway            text not null check (gateway in ('razorpay', 'cashfree', 'instamojo')),
  event_id           text not null,
  event_type         text,
  verified           boolean not null default false,
  gateway_order_id   text,
  gateway_payment_id text,
  amount_paise       bigint,
  request_id         uuid references public.purchase_requests(id) on delete set null,
  outcome            text,
  payload            jsonb,
  received_at        timestamptz not null default now(),
  unique (gateway, event_id)
);
create index if not exists idx_payment_events_order on public.payment_events (gateway, gateway_order_id);
create index if not exists idx_payment_events_time on public.payment_events (received_at desc);

alter table public.payment_events enable row level security;
revoke all on public.payment_events from anon, authenticated;
grant select on public.payment_events to authenticated;
drop policy if exists p_payment_events_read on public.payment_events;
create policy p_payment_events_read on public.payment_events for select
  using ((select public.has_platform_permission('finance.read')));

-- --------------------------------------------------- D. buyer_referrals ----

create table if not exists public.buyer_referrals (
  buyer_id            uuid primary key references public.profiles(id) on delete cascade,
  referred_by_partner uuid not null references public.affiliate_partners(id) on delete cascade,
  first_request_id    uuid references public.purchase_requests(id) on delete set null,
  created_at          timestamptz not null default now()
);
create index if not exists idx_buyer_referrals_partner on public.buyer_referrals (referred_by_partner);

alter table public.buyer_referrals enable row level security;
revoke all on public.buyer_referrals from anon, authenticated;
grant select on public.buyer_referrals to authenticated;
drop policy if exists p_buyer_referrals_read on public.buyer_referrals;
create policy p_buyer_referrals_read on public.buyer_referrals for select
  using (
    buyer_id = (select auth.uid())
    or (select public.has_platform_permission('finance.read'))
  );

comment on table public.buyer_referrals is
  'First-touch direct referrer per buyer (0281). Set by the first confirmed sale with a valid partner code; never by the buyer''s own code; never overwritten. Writes only via _purchase_confirm.';

/* Internal: the partner code a sale to this buyer should credit. The pinned
   first-touch partner wins over whatever code came with the request. */
create or replace function public._purchase_referral_code(p_buyer uuid, p_code text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select p.code from public.buyer_referrals r
       join public.affiliate_partners p on p.id = r.referred_by_partner
      where r.buyer_id = p_buyer and p.user_id is distinct from p_buyer),
    public._purchase_clean_code(p_code, p_buyer)
  );
$$;
revoke all on function public._purchase_referral_code(uuid, text) from public, anon, authenticated;

-- ------------------------------------------------------------ E. ladder ----

create or replace function public.enrol_level_check(p_user uuid, p_level text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ladder text[] := array['boss', 'ubm', 'msgb', 'sip', 'vkm'];
  v_want   int := array_position(v_ladder, lower(coalesce(p_level, '')));
  v_cur    int := coalesce(array_position(v_ladder, public.member_level(p_user)), 1);
  v_boss   boolean;
  v_next   int;
begin
  if v_want is null then return 'not_next_level'; end if;

  v_boss := v_cur > 1
    or coalesce((select boss_owned_by_default from public.payment_settings where id), false)
    or exists (select 1 from public.purchase_requests
                where user_id = p_user and kind = 'level' and level = 'boss' and status = 'paid');

  v_next := case when v_boss then v_cur + 1 else 1 end;

  if v_want < v_next then return 'already_owned'; end if;
  if v_want > v_next then return 'not_next_level'; end if;
  return null;
end;
$$;
revoke all on function public.enrol_level_check(uuid, text) from public, anon, authenticated;
grant execute on function public.enrol_level_check(uuid, text) to service_role;

/* The caller's own next level ('boss'..'vkm', or null at the top). */
create or replace function public.my_next_level()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select l from unnest(array['boss', 'ubm', 'msgb', 'sip', 'vkm']) l
   where (select auth.uid()) is not null
     and public.enrol_level_check((select auth.uid()), l) is null
   limit 1;
$$;
revoke all on function public.my_next_level() from public, anon;
grant execute on function public.my_next_level() to authenticated;

-- ------------------------------------------- request_purchase (restated) ---
-- Same as 0260 with: the ladder (E), the group gate (G) and the pinned
-- referrer (D).

create or replace function public.request_purchase(
  p_kind text,
  p_level text default null,
  p_course uuid default null,
  p_affiliate_code text default null,
  p_offer_slug text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_offer public.affiliate_offers;
  v_req   public.purchase_requests;
  v_level text := lower(nullif(btrim(coalesce(p_level, '')), ''));
  v_block text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'sign_in_required');
  end if;
  if p_kind not in ('level', 'course') then
    return jsonb_build_object('ok', false, 'reason', 'bad_kind');
  end if;
  if p_kind = 'level' and (v_level is null or v_level not in ('boss','ubm','msgb','sip','vkm')) then
    return jsonb_build_object('ok', false, 'reason', 'bad_level');
  end if;
  if p_kind = 'course' and p_course is null then
    return jsonb_build_object('ok', false, 'reason', 'bad_course');
  end if;

  v_offer := public._purchase_offer(p_kind, v_level, p_course);
  if v_offer.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_for_sale');
  end if;

  if p_kind = 'level' then
    v_block := public.enrol_level_check(v_uid, v_level);
    if v_block is not null then
      return jsonb_build_object('ok', false, 'reason', v_block, 'hint', v_block,
                                'next_level', public.my_next_level());
    end if;
  else
    if exists (select 1 from public.enrollments where user_id = v_uid and course_id = p_course) then
      return jsonb_build_object('ok', false, 'reason', 'already_enrolled', 'hint', 'already_owned');
    end if;
    v_block := public.course_audience_block(p_course, v_uid);
    if v_block in ('group', 'group_expired') then
      return jsonb_build_object('ok', false, 'reason', 'not_in_group', 'hint', v_block);
    elsif v_block is not null then
      return jsonb_build_object('ok', false, 'reason', 'not_in_level', 'hint', v_block);
    end if;
  end if;

  select * into v_req from public.purchase_requests
   where user_id = v_uid and kind = p_kind and status = 'pending'
     and ((p_kind = 'level' and level = v_level) or (p_kind = 'course' and course_id = p_course))
   limit 1;
  if v_req.id is not null then
    return jsonb_build_object('ok', true, 'request_id', v_req.id, 'price_inr', v_req.price_inr,
                              'reason', 'already_pending');
  end if;

  begin
    insert into public.purchase_requests (
      user_id, kind, level, course_id, offer_id, price_inr, affiliate_code, affiliate_offer_slug
    ) values (
      v_uid, p_kind,
      case when p_kind = 'level' then v_level end,
      case when p_kind = 'course' then p_course end,
      v_offer.id, v_offer.price_inr,
      public._purchase_referral_code(v_uid, p_affiliate_code),
      nullif(btrim(coalesce(p_offer_slug, '')), '')
    )
    returning * into v_req;
  exception when unique_violation then
    select * into v_req from public.purchase_requests
     where user_id = v_uid and kind = p_kind and status = 'pending'
       and ((p_kind = 'level' and level = v_level) or (p_kind = 'course' and course_id = p_course))
     limit 1;
    return jsonb_build_object('ok', true, 'request_id', v_req.id, 'price_inr', v_req.price_inr,
                              'reason', 'already_pending');
  end;

  return jsonb_build_object('ok', true, 'request_id', v_req.id, 'price_inr', v_req.price_inr, 'reason', null);
end;
$$;

revoke all on function public.request_purchase(text, text, uuid, text, text) from public, anon;
grant execute on function public.request_purchase(text, text, uuid, text, text) to authenticated;

-- ------------------------------------------ _purchase_confirm (restated) ---
-- Same as 0260 with:
--   * 'awaiting_payment' is confirmable as well as 'pending';
--   * method 'gateway';
--   * the pinned first-touch partner (buyer_referrals) is the only partner a
--     sale can credit, and the first credited partner gets pinned;
--   * a gateway sale never moves a member DOWN the ladder (a stale order paid
--     late still records the money, but keeps the higher level).

create or replace function public._purchase_confirm(
  p_request uuid, p_amount_inr numeric, p_method text, p_ref text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ladder  text[] := array['boss', 'ubm', 'msgb', 'sip', 'vkm'];
  v_req     public.purchase_requests;
  v_offer   public.affiliate_offers;
  v_partner public.affiliate_partners;
  v_code    text;
  v_amount  numeric(12,2);
  v_comm    numeric(12,2);
  v_capped  boolean := false;
  v_conv    uuid;
  v_reason  text;
begin
  select * into v_req from public.purchase_requests where id = p_request for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_request');
  end if;
  if v_req.status = 'paid' then
    return jsonb_build_object('ok', true, 'already', true, 'conversion_id', v_req.conversion_id);
  end if;
  if v_req.status not in ('pending', 'awaiting_payment') then
    return jsonb_build_object('ok', false, 'reason', 'not_pending');
  end if;
  if p_method is not null and p_method not in ('upi', 'bank', 'cash', 'card', 'other', 'gateway') then
    return jsonb_build_object('ok', false, 'reason', 'bad_method');
  end if;

  v_amount := coalesce(p_amount_inr, v_req.price_inr);
  if v_amount < 0 then
    return jsonb_build_object('ok', false, 'reason', 'bad_amount');
  end if;

  if v_req.kind = 'level' then
    if p_method = 'gateway'
       and coalesce(array_position(v_ladder, public.member_level(v_req.user_id)), 1)
           >= array_position(v_ladder, v_req.level) then
      null; -- already at or above this level: keep it
    else
      perform set_config('app.level_grant', 'on', true);
      update public.profiles
         set uniklife_journey = v_req.level, updated_by_origin = 'admin'
       where id = v_req.user_id;
      perform set_config('app.level_grant', 'off', true);
    end if;
  else
    perform set_config('app.course_grant', 'on', true);
    insert into public.enrollments (course_id, user_id)
    values (v_req.course_id, v_req.user_id)
    on conflict do nothing;
    perform set_config('app.course_grant', 'off', true);
  end if;

  -- Commission: the direct partner only. Pinned first-touch partner first.
  v_code := public._purchase_referral_code(v_req.user_id, v_req.affiliate_code);

  if v_code is not null and v_req.offer_id is not null and v_amount > 0 then
    select * into v_offer from public.affiliate_offers where id = v_req.offer_id;
    select * into v_partner from public.affiliate_partners
     where lower(code) = lower(v_code) and status = 'active';

    if v_partner.id is null then
      v_reason := 'partner_inactive';
    elsif v_partner.user_id = v_req.user_id then
      v_reason := 'self_referral';
    else
      -- First touch wins: pin this partner if nobody is pinned yet.
      insert into public.buyer_referrals (buyer_id, referred_by_partner, first_request_id)
      values (v_req.user_id, v_partner.id, v_req.id)
      on conflict (buyer_id) do nothing;

      if not exists (select 1 from public.affiliate_enrollments e
                      where e.partner_id = v_partner.id and e.offer_id = v_offer.id
                        and e.status = 'approved') then
        v_reason := 'not_enrolled';
      else
        v_comm := case when v_offer.commission_kind = 'percent'
                       then round(v_amount * v_offer.commission_value / 100.0, 2)
                       else least(v_offer.commission_value, v_amount) end;
        if v_offer.max_commission_inr is not null and v_comm > v_offer.max_commission_inr then
          v_comm := v_offer.max_commission_inr;
          v_capped := true;
        end if;

        insert into public.affiliate_conversions (
          partner_id, offer_id, buyer_id, source, external_ref,
          sale_amount_inr, commission_inr, rate_kind, rate_value, status, mature_at, note
        ) values (
          v_partner.id, v_offer.id, v_req.user_id, 'sale', 'purchase:' || v_req.id,
          v_amount, v_comm, v_offer.commission_kind, v_offer.commission_value, 'pending',
          now() + make_interval(days => v_offer.hold_days),
          case when v_capped then format('Capped at the offer maximum of ₹%s', v_offer.max_commission_inr) end
        )
        on conflict do nothing
        returning id into v_conv;

        if v_conv is null then
          select id into v_conv from public.affiliate_conversions
           where offer_id = v_offer.id and external_ref = 'purchase:' || v_req.id;
        end if;
      end if;
    end if;
  end if;

  update public.purchase_requests
     set status = 'paid',
         amount_paid_inr = v_amount,
         payment_method = p_method,
         payment_ref = nullif(btrim(coalesce(p_ref, '')), ''),
         affiliate_code = coalesce(v_partner.code, affiliate_code),
         decided_by = auth.uid(),
         decided_at = now(),
         paid_at = coalesce(paid_at, now()),
         conversion_id = v_conv
   where id = v_req.id;

  return jsonb_build_object(
    'ok', true, 'request_id', v_req.id, 'amount_inr', v_amount,
    'conversion_id', v_conv, 'commission_inr', v_comm, 'capped', v_capped,
    'commission_skipped', v_reason
  );
end;
$$;
revoke all on function public._purchase_confirm(uuid, numeric, text, text) from public, anon, authenticated;

-- ---------------------------------------------------- F. gateway path ------

/* Service role only (enrol-checkout). Validates and creates the
   awaiting_payment row from the DB price. Returns
   { ok, request_id, amount_paise, title, kind, level, course_id, course_slug }
   or { ok:false, code } with code in not_found | not_next_level |
   already_owned | not_in_group | not_in_level. */
create or replace function public.enrol_create_request(
  p_user uuid, p_offer_slug text, p_affiliate_code text, p_gateway text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_offer  public.affiliate_offers;
  v_course public.courses;
  v_kind   text;
  v_block  text;
  v_req    public.purchase_requests;
begin
  if p_user is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if p_gateway not in ('razorpay', 'cashfree', 'instamojo') then
    return jsonb_build_object('ok', false, 'code', 'no_gateway');
  end if;

  select * into v_offer from public.affiliate_offers
   where slug = btrim(coalesce(p_offer_slug, '')) and active = true and price_inr > 0
     and ((kind = 'membership' and level is not null) or (kind = 'course' and course_id is not null));
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  v_kind := case when v_offer.kind = 'membership' then 'level' else 'course' end;

  if v_kind = 'level' then
    v_block := public.enrol_level_check(p_user, v_offer.level);
    if v_block is not null then
      return jsonb_build_object('ok', false, 'code', v_block, 'next_level',
        (select l from unnest(array['boss','ubm','msgb','sip','vkm']) l
          where public.enrol_level_check(p_user, l) is null limit 1));
    end if;
  else
    select * into v_course from public.courses where id = v_offer.course_id;
    if not found then
      return jsonb_build_object('ok', false, 'code', 'not_found');
    end if;
    if exists (select 1 from public.enrollments where user_id = p_user and course_id = v_course.id) then
      return jsonb_build_object('ok', false, 'code', 'already_owned');
    end if;
    v_block := public.course_audience_block(v_course.id, p_user);
    if v_block in ('group', 'group_expired') then
      return jsonb_build_object('ok', false, 'code', 'not_in_group', 'hint', v_block);
    elsif v_block is not null then
      return jsonb_build_object('ok', false, 'code', 'not_in_level', 'hint', v_block);
    end if;
  end if;

  -- An earlier unpaid checkout for the same item is superseded. A late payment
  -- on it is still honoured by enrol_gateway_confirm.
  update public.purchase_requests
     set status = 'cancelled', decided_at = now(), note = coalesce(note, 'superseded by a new checkout')
   where user_id = p_user and kind = v_kind and status = 'awaiting_payment'
     and ((v_kind = 'level' and level = v_offer.level) or (v_kind = 'course' and course_id = v_offer.course_id));

  insert into public.purchase_requests (
    user_id, kind, level, course_id, offer_id, price_inr, affiliate_code, affiliate_offer_slug,
    status, gateway, amount_paise
  ) values (
    p_user, v_kind,
    case when v_kind = 'level' then v_offer.level end,
    case when v_kind = 'course' then v_offer.course_id end,
    v_offer.id, v_offer.price_inr,
    public._purchase_referral_code(p_user, p_affiliate_code),
    v_offer.slug,
    'awaiting_payment', p_gateway, round(v_offer.price_inr * 100)::bigint
  )
  returning * into v_req;

  return jsonb_build_object(
    'ok', true, 'request_id', v_req.id, 'amount_paise', v_req.amount_paise,
    'title', coalesce(v_course.title, v_offer.title), 'kind', v_kind,
    'level', v_req.level, 'course_id', v_req.course_id, 'course_slug', v_course.slug
  );
end;
$$;
revoke all on function public.enrol_create_request(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.enrol_create_request(uuid, text, text, text) to service_role;


/* Service role only (enrol-checkout, kind 'event'). The held event_orders row
   is made first by event_register under the member's own JWT (capacity, sales
   window, GST — unchanged 0185 logic); this wraps it in an awaiting_payment
   request so the same gateway/webhook/verify path confirms it. */
create or replace function public.enrol_create_event_request(
  p_user uuid, p_event_order uuid, p_gateway text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_o   public.event_orders;
  v_ev  public.events;
  v_req public.purchase_requests;
begin
  if p_gateway not in ('razorpay', 'cashfree', 'instamojo') then
    return jsonb_build_object('ok', false, 'code', 'no_gateway');
  end if;
  select * into v_o from public.event_orders where id = p_event_order and user_id = p_user;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_o.state = 'confirmed' then
    return jsonb_build_object('ok', false, 'code', 'already_owned');
  end if;
  if v_o.state <> 'held' or v_o.amount_total <= 0 then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  select * into v_ev from public.events where id = v_o.event_id;

  insert into public.purchase_requests (
    user_id, kind, event_order_id, price_inr, status, gateway, amount_paise, note
  ) values (
    p_user, 'event', v_o.id, v_o.amount_total / 100.0, 'awaiting_payment', p_gateway,
    v_o.amount_total, format('%s × %s', v_o.quantity, coalesce(v_ev.title, 'event'))
  )
  returning * into v_req;

  return jsonb_build_object(
    'ok', true, 'request_id', v_req.id, 'amount_paise', v_req.amount_paise,
    'title', coalesce(v_ev.title, 'Event ticket'), 'kind', 'event',
    'event_order_id', v_o.id, 'event_id', v_o.event_id, 'quantity', v_o.quantity
  );
end;
$$;
revoke all on function public.enrol_create_event_request(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.enrol_create_event_request(uuid, uuid, text) to service_role;

/* Service role only (webhook + verify). p_ref is the gateway order id OR the
   payment-link id. Idempotent. The captured amount must equal the snapshot.
   Levels/courses confirm through _purchase_confirm (method 'gateway', ref =
   payment id); events through event_confirm_order (tickets issued). */
create or replace function public.enrol_gateway_confirm(
  p_gateway text, p_ref text, p_payment_id text, p_amount_paise bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.purchase_requests;
  v_res jsonb;
begin
  select * into v_req from public.purchase_requests
   where gateway = p_gateway and (gateway_order_id = p_ref or gateway_link_id = p_ref)
   order by created_at desc
   limit 1
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_request');
  end if;
  if v_req.status = 'paid' then
    return jsonb_build_object('ok', true, 'already', true, 'request_id', v_req.id);
  end if;
  if v_req.status in ('rejected', 'refunded') then
    return jsonb_build_object('ok', false, 'reason', 'not_payable', 'request_id', v_req.id);
  end if;
  if p_amount_paise is null or v_req.amount_paise is null or p_amount_paise <> v_req.amount_paise then
    return jsonb_build_object('ok', false, 'reason', 'amount_mismatch', 'request_id', v_req.id,
                              'expected', v_req.amount_paise, 'got', p_amount_paise);
  end if;

  update public.purchase_requests
     set status = 'awaiting_payment',
         gateway_payment_id = coalesce(nullif(btrim(coalesce(p_payment_id, '')), ''), gateway_payment_id),
         paid_at = coalesce(paid_at, now())
   where id = v_req.id;

  if v_req.kind = 'event' then
    v_res := public.event_confirm_order(v_req.event_order_id, null, coalesce(v_req.gateway_order_id, p_ref));
    -- Money arrived either way; the request records it. A sold-out-after-payment
    -- result is surfaced for a manual refund.
    update public.purchase_requests
       set status = 'paid', amount_paid_inr = v_req.amount_paise / 100.0,
           payment_method = 'gateway', payment_ref = nullif(btrim(coalesce(p_payment_id, '')), ''),
           decided_at = now(),
           note = case when coalesce((v_res->>'ok')::boolean, false) then note
                       else concat_ws(' · ', note, 'REFUND REQUIRED: ' || coalesce(v_res->>'reason', 'confirm failed')) end
     where id = v_req.id;
    return v_res || jsonb_build_object('request_id', v_req.id);
  end if;

  v_res := public._purchase_confirm(v_req.id, v_req.amount_paise / 100.0, 'gateway', p_payment_id);
  return v_res || jsonb_build_object('request_id', v_req.id);
end;
$$;
revoke all on function public.enrol_gateway_confirm(text, text, text, bigint) from public, anon, authenticated;
grant execute on function public.enrol_gateway_confirm(text, text, text, bigint) to service_role;
