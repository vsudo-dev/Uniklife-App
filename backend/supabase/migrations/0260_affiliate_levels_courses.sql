-- ============================================================================
--  0260 — Affiliates sell LEVELS and COURSES, paid offline, confirmed by staff
--
--  Subscriptions were removed on 2026-09-11. What the platform actually sells
--  now is a member level (BOSS → UBM → MSGB → SIP → VKM) and paid courses, and
--  the money is collected offline (UPI, bank transfer, cash, card machine).
--  Nothing is granted until a staff member with finance.write says the money
--  arrived.
--
--  The flow:
--    1. A member asks to buy (request_purchase) — a `purchase_requests` row,
--       price snapshotted from the active offer, affiliate attribution copied
--       from the link they came in on (never their own code).
--    2. Staff confirm (staff_confirm_purchase) or ring up a walk-in sale in one
--       step (staff_record_sale). That grants the level / enrols the course and,
--       when a real partner referred the buyer, writes ONE pending commission
--       row to the existing ledger (`affiliate_conversions`), idempotent on
--       external_ref 'purchase:<request id>'. One-time commission, no renewals.
--    3. A refund (staff_refund_purchase) reverses the commission. It does NOT
--       take the level or course back — staff do that by hand if they mean to.
--
--  Two locks make the money step the only way in:
--    * LEVEL LOCK — a member can no longer write their own uniklife_journey.
--      Only staff, the service role (imports, sync, admin-ops), or a function
--      that sets the transaction-local flag app.level_grant may change it.
--    * PAID COURSE GATE — enrolling in a course that is not free (is_free false
--      and price > 0) needs staff, the author, the service role, or the flag
--      app.course_grant. Existing enrolments are untouched.
--
--  Plan leftovers go: plan-seeded membership offers are DEACTIVATED (never
--  deleted — ledger rows point at them), plan_key / recurring_months are no
--  longer read by any function, and the plan index is dropped.
-- ============================================================================

-- ------------------------------------------------------------- A. offers ----

alter table public.affiliate_offers
  add column if not exists level text
    check (level is null or level in ('boss', 'ubm', 'msgb', 'sip', 'vkm'));

comment on column public.affiliate_offers.level is
  'For kind = membership: the member level this offer sells. price_inr is the authoritative price for membership and course offers (0260).';
comment on column public.affiliate_offers.price_inr is
  'Authoritative sale price for membership (level) and course offers since 0260 — request_purchase snapshots it. Display-only for other kinds.';

-- Plan-seeded membership offers describe subscriptions that no longer exist.
update public.affiliate_offers
   set active = false, updated_at = now()
 where plan_key is not null and active = true;

-- One-time commission from here on. The column stays for history.
alter table public.affiliate_offers alter column recurring_months set default 0;

drop index if exists public.idx_aff_offers_plan;

create unique index if not exists uq_aff_offer_active_level
  on public.affiliate_offers (level)
  where active = true and kind = 'membership' and level is not null;

create unique index if not exists uq_aff_offer_active_course
  on public.affiliate_offers (course_id)
  where active = true and kind = 'course' and course_id is not null;

-- A staff-confirmed offline sale is its own attribution source.
do $$
declare c text;
begin
  select conname into c
    from pg_constraint
   where conrelid = 'public.affiliate_conversions'::regclass
     and contype = 'c'
     and pg_get_constraintdef(oid) ilike '%source%payment%manual%';
  if c is not null then
    execute format('alter table public.affiliate_conversions drop constraint %I', c);
  end if;
end $$;
alter table public.affiliate_conversions
  add constraint affiliate_conversions_source_check
  check (source in ('payment', 'manual', 'webhook', 'sale'));

-- ---------------------------------------------------- B. purchase_requests --

create table if not exists public.purchase_requests (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references public.profiles(id) on delete cascade,
  kind                 text not null check (kind in ('level', 'course')),
  level                text check (level is null or level in ('boss', 'ubm', 'msgb', 'sip', 'vkm')),
  course_id            uuid references public.courses(id) on delete set null,
  offer_id             uuid references public.affiliate_offers(id) on delete set null,
  price_inr            numeric(12,2) not null check (price_inr >= 0),
  affiliate_code       text,
  affiliate_offer_slug text,
  status               text not null default 'pending'
    check (status in ('pending', 'paid', 'cancelled', 'rejected', 'refunded')),
  payment_method       text check (payment_method is null or payment_method in ('upi', 'bank', 'cash', 'card', 'other')),
  payment_ref          text,
  amount_paid_inr      numeric(12,2) check (amount_paid_inr is null or amount_paid_inr >= 0),
  note                 text,
  created_at           timestamptz not null default now(),
  decided_by           uuid references public.profiles(id) on delete set null,
  decided_at           timestamptz,
  conversion_id        uuid references public.affiliate_conversions(id) on delete set null,
  constraint purchase_request_target check (
    (kind = 'level'  and level is not null) or
    (kind = 'course' and course_id is not null)
  )
);

create unique index if not exists uq_purchase_pending
  on public.purchase_requests (user_id, kind, coalesce(level, course_id::text))
  where status = 'pending';
create index if not exists idx_purchase_status on public.purchase_requests (status, created_at desc);
create index if not exists idx_purchase_user on public.purchase_requests (user_id, created_at desc);

alter table public.purchase_requests enable row level security;

drop policy if exists p_purchase_read on public.purchase_requests;
create policy p_purchase_read on public.purchase_requests for select
  using (
    user_id = (select auth.uid())
    or (select public.has_platform_permission('finance.read'))
  );

-- Writes only through the functions below. (Supabase default privileges give
-- anon/authenticated ALL on every new table — take it back.)
revoke all on public.purchase_requests from anon, authenticated;
grant select on public.purchase_requests to authenticated;

-- ------------------------------------------------------- D. level lock -----

create or replace function public.tg_profile_level_lock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.uniklife_journey is not distinct from old.uniklife_journey then
    return new;
  end if;
  if coalesce(current_setting('app.level_grant', true), '') = 'on' then return new; end if;
  if (select auth.role()) = 'service_role' then return new; end if;
  -- No JWT at all: SQL editor, migrations, cron. Anon cannot update profiles.
  if (select auth.uid()) is null then return new; end if;
  if public.is_platform_staff() then return new; end if;

  raise exception 'Your level changes when you buy it or staff grant it'
    using errcode = '42501', hint = 'level_locked';
end;
$$;

drop trigger if exists trg_profile_level_lock on public.profiles;
create trigger trg_profile_level_lock
  before update of uniklife_journey on public.profiles
  for each row execute function public.tg_profile_level_lock();

-- ------------------------------------------------- E. paid course gate -----

create or replace function public.tg_enrollment_paid_gate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_course public.courses;
begin
  if coalesce(current_setting('app.course_grant', true), '') = 'on' then return new; end if;
  if (select auth.role()) = 'service_role' then return new; end if;
  if (select auth.uid()) is null then return new; end if;
  if public.is_platform_staff() then return new; end if;

  select * into v_course from public.courses where id = new.course_id;
  if not found then return new; end if;
  if coalesce(v_course.is_free, false) or coalesce(v_course.price, 0) <= 0 then return new; end if;
  if v_course.author_id = (select auth.uid()) then return new; end if;

  -- The client enrols with an upsert; a BEFORE INSERT trigger fires even when
  -- the row already exists. An existing (paid-for or legacy) enrolment is fine.
  if exists (select 1 from public.enrollments e
              where e.course_id = new.course_id and e.user_id = new.user_id) then
    return new;
  end if;

  raise exception 'This course needs to be purchased'
    using errcode = '42501', hint = 'purchase_required',
          detail = format('{"feature":"lms.course","reason":"purchase_required","course_id":"%s"}', new.course_id);
end;
$$;

drop trigger if exists trg_enrollment_paid_gate on public.enrollments;
create trigger trg_enrollment_paid_gate
  before insert on public.enrollments
  for each row execute function public.tg_enrollment_paid_gate();

-- ------------------------------------------------------------ C. RPCs ------

/* Public price list. */
create or replace function public.purchasable_catalog()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'levels', coalesce((
      select jsonb_agg(jsonb_build_object(
               'level', o.level, 'offer_id', o.id, 'price_inr', o.price_inr,
               'title', o.title, 'active', o.active)
             order by array_position(array['boss','ubm','msgb','sip','vkm'], o.level))
        from public.affiliate_offers o
       where o.kind = 'membership' and o.level is not null
         and o.active = true and o.price_inr > 0
    ), '[]'::jsonb),
    'courses', coalesce((
      select jsonb_agg(jsonb_build_object(
               'course_id', o.course_id, 'offer_id', o.id, 'price_inr', o.price_inr,
               'title', coalesce(c.title, o.title))
             order by o.sort_order, c.title)
        from public.affiliate_offers o
        join public.courses c on c.id = o.course_id
       where o.kind = 'course' and o.active = true and o.price_inr > 0
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.purchasable_catalog() from public;
grant execute on function public.purchasable_catalog() to anon, authenticated;

/* Internal: the active offer for an item. */
create or replace function public._purchase_offer(p_kind text, p_level text, p_course uuid)
returns public.affiliate_offers
language sql
stable
security definer
set search_path = public
as $$
  select o.* from public.affiliate_offers o
   where o.active = true and o.price_inr > 0
     and ((p_kind = 'level'  and o.kind = 'membership' and o.level = p_level)
       or (p_kind = 'course' and o.kind = 'course' and o.course_id = p_course))
   order by o.sort_order
   limit 1;
$$;
revoke all on function public._purchase_offer(text, text, uuid) from public, anon, authenticated;

/* Internal: an affiliate code that may be credited for this buyer, or null. */
create or replace function public._purchase_clean_code(p_code text, p_buyer uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.code from public.affiliate_partners p
   where lower(p.code) = lower(nullif(btrim(coalesce(p_code, '')), ''))
     and p.user_id is distinct from p_buyer
   limit 1;
$$;
revoke all on function public._purchase_clean_code(text, uuid) from public, anon, authenticated;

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
  v_cur   text;
  v_c     public.courses;
  v_req   public.purchase_requests;
  v_level text := lower(nullif(btrim(coalesce(p_level, '')), ''));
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
    select uniklife_journey into v_cur from public.profiles where id = v_uid;
    if v_cur = v_level then
      return jsonb_build_object('ok', false, 'reason', 'already_at_level');
    end if;
  else
    if exists (select 1 from public.enrollments where user_id = v_uid and course_id = p_course) then
      return jsonb_build_object('ok', false, 'reason', 'already_enrolled');
    end if;
    select * into v_c from public.courses where id = p_course;
    if not public.audience_allows(v_c.audience_all, v_c.audience_levels, v_uid) then
      return jsonb_build_object('ok', false, 'reason', 'not_in_level');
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
      public._purchase_clean_code(p_affiliate_code, v_uid),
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

create or replace function public.cancel_my_purchase(p_request uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_id uuid;
begin
  update public.purchase_requests
     set status = 'cancelled', decided_at = now(), decided_by = auth.uid()
   where id = p_request and user_id = auth.uid() and status = 'pending'
  returning id into v_id;
  if v_id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_pending');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.cancel_my_purchase(uuid) from public, anon;
grant execute on function public.cancel_my_purchase(uuid) to authenticated;

/* Internal worker shared by confirm and record-sale. Caller has checked
   finance.write. */
create or replace function public._purchase_confirm(
  p_request uuid, p_amount_inr numeric, p_method text, p_ref text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req     public.purchase_requests;
  v_offer   public.affiliate_offers;
  v_partner public.affiliate_partners;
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
  if v_req.status <> 'pending' then
    return jsonb_build_object('ok', false, 'reason', 'not_pending');
  end if;
  if p_method is not null and p_method not in ('upi', 'bank', 'cash', 'card', 'other') then
    return jsonb_build_object('ok', false, 'reason', 'bad_method');
  end if;

  v_amount := coalesce(p_amount_inr, v_req.price_inr);
  if v_amount < 0 then
    return jsonb_build_object('ok', false, 'reason', 'bad_amount');
  end if;

  -- Grant. The flags are transaction-local and switched off again straight
  -- after, so nothing else in this transaction inherits the bypass.
  if v_req.kind = 'level' then
    perform set_config('app.level_grant', 'on', true);
    update public.profiles
       set uniklife_journey = v_req.level, updated_by_origin = 'admin'
     where id = v_req.user_id;
    perform set_config('app.level_grant', 'off', true);
  else
    perform set_config('app.course_grant', 'on', true);
    insert into public.enrollments (course_id, user_id)
    values (v_req.course_id, v_req.user_id)
    on conflict do nothing;
    perform set_config('app.course_grant', 'off', true);
  end if;

  -- Commission: one-time, only for a real, active, enrolled partner who is
  -- not the buyer. Same enrolment rule as affiliate_capture_payment.
  if v_req.affiliate_code is not null and v_req.offer_id is not null and v_amount > 0 then
    select * into v_offer from public.affiliate_offers where id = v_req.offer_id;
    select * into v_partner from public.affiliate_partners
     where lower(code) = lower(v_req.affiliate_code) and status = 'active';

    if v_partner.id is null then
      v_reason := 'partner_inactive';
    elsif v_partner.user_id = v_req.user_id then
      v_reason := 'self_referral';
    elsif not exists (select 1 from public.affiliate_enrollments e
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

  update public.purchase_requests
     set status = 'paid',
         amount_paid_inr = v_amount,
         payment_method = p_method,
         payment_ref = nullif(btrim(coalesce(p_ref, '')), ''),
         decided_by = auth.uid(),
         decided_at = now(),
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

create or replace function public.staff_confirm_purchase(
  p_request uuid, p_amount_inr numeric default null, p_method text default null, p_ref text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_platform_permission('finance.write') then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  return public._purchase_confirm(p_request, p_amount_inr, p_method, p_ref);
end;
$$;

revoke all on function public.staff_confirm_purchase(uuid, numeric, text, text) from public, anon;
grant execute on function public.staff_confirm_purchase(uuid, numeric, text, text) to authenticated;

create or replace function public.staff_record_sale(
  p_user uuid,
  p_kind text,
  p_level text default null,
  p_course uuid default null,
  p_amount_inr numeric default null,
  p_method text default null,
  p_ref text default null,
  p_affiliate_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_offer public.affiliate_offers;
  v_level text := lower(nullif(btrim(coalesce(p_level, '')), ''));
  v_req   uuid;
  v_code  text;
begin
  if not public.has_platform_permission('finance.write') then
    raise exception 'not authorized' using errcode = '42501';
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
  if not exists (select 1 from public.profiles where id = p_user) then
    return jsonb_build_object('ok', false, 'reason', 'no_user');
  end if;

  v_offer := public._purchase_offer(p_kind, v_level, p_course);
  if v_offer.id is null and p_amount_inr is null then
    return jsonb_build_object('ok', false, 'reason', 'not_for_sale');
  end if;

  v_code := public._purchase_clean_code(p_affiliate_code, p_user);

  select id into v_req from public.purchase_requests
   where user_id = p_user and kind = p_kind and status = 'pending'
     and ((p_kind = 'level' and level = v_level) or (p_kind = 'course' and course_id = p_course))
   limit 1;

  if v_req is null then
    insert into public.purchase_requests (
      user_id, kind, level, course_id, offer_id, price_inr, affiliate_code, note
    ) values (
      p_user, p_kind,
      case when p_kind = 'level' then v_level end,
      case when p_kind = 'course' then p_course end,
      v_offer.id, coalesce(v_offer.price_inr, p_amount_inr), v_code, 'Recorded by staff'
    )
    returning id into v_req;
  elsif v_code is not null then
    update public.purchase_requests set affiliate_code = v_code
     where id = v_req and affiliate_code is null;
  end if;

  return public._purchase_confirm(v_req, p_amount_inr, p_method, p_ref);
end;
$$;

revoke all on function public.staff_record_sale(uuid, text, text, uuid, numeric, text, text, text) from public, anon;
grant execute on function public.staff_record_sale(uuid, text, text, uuid, numeric, text, text, text) to authenticated;

create or replace function public.staff_reject_purchase(p_request uuid, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_id uuid;
begin
  if not public.has_platform_permission('finance.write') then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  update public.purchase_requests
     set status = 'rejected', decided_by = auth.uid(), decided_at = now(),
         note = nullif(btrim(coalesce(p_reason, '')), '')
   where id = p_request and status = 'pending'
  returning id into v_id;
  if v_id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_pending');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.staff_reject_purchase(uuid, text) from public, anon;
grant execute on function public.staff_reject_purchase(uuid, text) to authenticated;

/* Money went back. The commission is reversed unless it was already paid out
   (then it is left alone and reported). The level / enrolment is NOT revoked. */
create or replace function public.staff_refund_purchase(p_request uuid, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req  public.purchase_requests;
  v_conv public.affiliate_conversions;
  v_rev  boolean := false;
begin
  if not public.has_platform_permission('finance.write') then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  select * into v_req from public.purchase_requests where id = p_request for update;
  if not found or v_req.status <> 'paid' then
    return jsonb_build_object('ok', false, 'reason', 'not_paid');
  end if;

  if v_req.conversion_id is not null then
    select * into v_conv from public.affiliate_conversions where id = v_req.conversion_id for update;
    if v_conv.id is not null and v_conv.status in ('pending', 'approved') then
      update public.affiliate_conversions
         set status = 'reversed', reversed_at = now(),
             note = trim(both ' ' from coalesce(note, '') || ' Refunded: ' || coalesce(p_reason, ''))
       where id = v_conv.id;
      v_rev := true;
    end if;
  end if;

  update public.purchase_requests
     set status = 'refunded', decided_by = auth.uid(), decided_at = now(),
         note = trim(both ' ' from coalesce(note, '') || ' Refund: ' || coalesce(p_reason, ''))
   where id = v_req.id;

  return jsonb_build_object(
    'ok', true, 'commission_reversed', v_rev,
    'commission_already_paid', coalesce(v_conv.status = 'paid', false),
    'access_revoked', false
  );
end;
$$;

revoke all on function public.staff_refund_purchase(uuid, text) from public, anon;
grant execute on function public.staff_refund_purchase(uuid, text) to authenticated;

/* A staff level change, free of charge, under the lock. */
create or replace function public.staff_grant_level(p_user uuid, p_level text, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_level text := lower(nullif(btrim(coalesce(p_level, '')), ''));
  v_id uuid;
begin
  if not public.has_platform_permission('users.write') then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if v_level is null or v_level not in ('boss','ubm','msgb','sip','vkm') then
    return jsonb_build_object('ok', false, 'reason', 'bad_level');
  end if;
  perform set_config('app.level_grant', 'on', true);
  update public.profiles
     set uniklife_journey = v_level, updated_by_origin = 'admin'
   where id = p_user
  returning id into v_id;
  perform set_config('app.level_grant', 'off', true);
  if v_id is null then
    return jsonb_build_object('ok', false, 'reason', 'no_user');
  end if;
  return jsonb_build_object('ok', true, 'level', v_level);
end;
$$;

revoke all on function public.staff_grant_level(uuid, text, text) from public, anon;
grant execute on function public.staff_grant_level(uuid, text, text) to authenticated;

-- ------------------------------------------ F. strip plans from capture ----

create or replace function public.affiliate_capture_payment(p_payment_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pay      public.payments;
  v_meta     jsonb;
  v_code     text;
  v_slug     text;
  v_partner  public.affiliate_partners;
  v_offer    public.affiliate_offers;
  v_comm     numeric(12,2);
  v_capped   boolean := false;
  v_conv_id  uuid;
begin
  select * into v_pay from public.payments where id = p_payment_id;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_payment');
  end if;
  if v_pay.status <> 'success' then
    return jsonb_build_object('ok', false, 'reason', 'not_successful');
  end if;
  if coalesce(v_pay.amount_inr, 0) <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'zero_amount');
  end if;
  if exists (select 1 from public.affiliate_conversions where payment_id = p_payment_id) then
    return jsonb_build_object('ok', true, 'already', true);
  end if;

  v_meta := coalesce(v_pay.meta, '{}'::jsonb) -> 'affiliate';
  v_code := nullif(btrim(coalesce(v_meta ->> 'code', '')), '');
  v_slug := nullif(btrim(coalesce(v_meta ->> 'offer', '')), '');

  -- Only an explicitly named offer. No plan matching, no renewals.
  if v_slug is not null then
    select * into v_offer from public.affiliate_offers where slug = v_slug;
  end if;
  if v_offer.id is null then
    return jsonb_build_object('ok', false, 'reason', 'no_offer');
  end if;

  if v_code is not null then
    select * into v_partner from public.affiliate_partners
    where lower(code) = lower(v_code) and status = 'active';
  end if;
  if v_partner.id is null then
    return jsonb_build_object('ok', false, 'reason',
      case when v_code is null then 'no_attribution' else 'partner_inactive' end);
  end if;

  if v_pay.user_id is not null and v_pay.user_id = v_partner.user_id then
    return jsonb_build_object('ok', false, 'reason', 'self_referral');
  end if;

  if not exists (
    select 1 from public.affiliate_enrollments e
    where e.partner_id = v_partner.id and e.offer_id = v_offer.id and e.status = 'approved'
  ) then
    return jsonb_build_object('ok', false, 'reason', 'not_enrolled');
  end if;

  v_comm := case when v_offer.commission_kind = 'percent'
                 then round(v_pay.amount_inr * v_offer.commission_value / 100.0, 2)
                 else least(v_offer.commission_value, v_pay.amount_inr) end;
  if v_offer.max_commission_inr is not null and v_comm > v_offer.max_commission_inr then
    v_comm := v_offer.max_commission_inr;
    v_capped := true;
  end if;

  insert into public.affiliate_conversions (
    partner_id, offer_id, buyer_id, source, payment_id,
    sale_amount_inr, commission_inr, rate_kind, rate_value, status, mature_at, note
  ) values (
    v_partner.id, v_offer.id, v_pay.user_id, 'payment', v_pay.id,
    v_pay.amount_inr, v_comm, v_offer.commission_kind, v_offer.commission_value, 'pending',
    now() + make_interval(days => v_offer.hold_days),
    case when v_capped
         then format('Capped at the offer maximum of ₹%s', v_offer.max_commission_inr)
    end
  )
  on conflict (payment_id) where payment_id is not null do nothing
  returning id into v_conv_id;

  if v_conv_id is null then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  return jsonb_build_object(
    'ok', true, 'conversion_id', v_conv_id, 'commission_inr', v_comm,
    'source', 'payment', 'capped', v_capped
  );
end;
$$;

revoke all on function public.affiliate_capture_payment(uuid) from public, anon, authenticated;
grant execute on function public.affiliate_capture_payment(uuid) to service_role;
