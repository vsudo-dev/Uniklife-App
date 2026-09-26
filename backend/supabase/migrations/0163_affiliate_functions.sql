-- ============================================================================
--  0163 — Affiliate programme: the operations
--
--  Every function here is `security definer`, so each one states plainly who is
--  allowed to call it and what it will refuse. The division that matters:
--
--    anon        may record that a link was clicked, and nothing else
--    authenticated may join, apply, edit payout details, request a payout
--    service_role may credit money
--    staff       may approve, reject, reverse and settle
--
--  ATTRIBUTION IS DECIDED AT CHECKOUT, NOT AT CAPTURE
--
--  The tempting design is to match a purchase back to a click by visitor id at
--  the moment money lands. It is also the fragile one: the visitor may have
--  switched device, cleared storage, or taken a week. So the affiliate code
--  travels with the checkout request, is validated there against a real
--  approved enrolment, and is stamped into `payments.meta`. Capture then reads
--  a decision the platform already made and verified, which is why capture can
--  afford to be strict and silent.
-- ============================================================================

-- ------------------------------------------------------------------ join ---

create or replace function public.affiliate_join()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_partner public.affiliate_partners;
  v_code    text;
  v_handle  text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Sign in to join the programme');
  end if;

  select * into v_partner from public.affiliate_partners where user_id = v_uid;
  if found then
    return jsonb_build_object('ok', true, 'partner', to_jsonb(v_partner), 'created', false);
  end if;

  /* Reuse the member's existing referral code so a link they have already
     shared keeps working, then fall back to their handle, then to random. */
  select code into v_code from public.referral_codes where user_id = v_uid limit 1;
  if v_code is null or btrim(v_code) = '' then
    select handle into v_handle from public.profiles where id = v_uid;
    v_code := nullif(upper(regexp_replace(coalesce(v_handle, ''), '[^A-Za-z0-9]', '', 'g')), '');
  end if;
  v_code := coalesce(v_code, 'UL' || upper(substr(md5(random()::text), 1, 6)));

  while exists (select 1 from public.affiliate_partners where lower(code) = lower(v_code)) loop
    v_code := v_code || upper(substr(md5(random()::text), 1, 3));
  end loop;

  insert into public.affiliate_partners (user_id, code, status)
  values (v_uid, v_code, 'pending')
  returning * into v_partner;

  return jsonb_build_object('ok', true, 'partner', to_jsonb(v_partner), 'created', true);
end;
$$;

revoke all on function public.affiliate_join() from public, anon;
grant execute on function public.affiliate_join() to authenticated;

-- ----------------------------------------------------------- apply to an ---
-- offer. Offers that do not require an application are approved on the spot,
-- which is what makes "activate" feel like one tap in the app.

create or replace function public.affiliate_apply_offer(p_offer_slug text, p_pitch text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_partner public.affiliate_partners;
  v_offer   public.affiliate_offers;
  v_row     public.affiliate_enrollments;
  v_status  text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Sign in first');
  end if;

  select * into v_partner from public.affiliate_partners where user_id = v_uid;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Join the affiliate programme first');
  end if;
  if v_partner.status <> 'active' then
    return jsonb_build_object('ok', false, 'error',
      case v_partner.status
        when 'pending'   then 'Your affiliate application is still being reviewed'
        when 'suspended' then 'Your affiliate account is suspended'
        else 'Your affiliate account is not active'
      end);
  end if;

  select * into v_offer from public.affiliate_offers
  where slug = p_offer_slug and active = true;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'That offer is not available');
  end if;

  v_status := case when v_offer.requires_application then 'pending' else 'approved' end;

  insert into public.affiliate_enrollments (partner_id, offer_id, status, pitch, decided_at)
  values (v_partner.id, v_offer.id, v_status, nullif(btrim(coalesce(p_pitch, '')), ''),
          case when v_status = 'approved' then now() end)
  on conflict (partner_id, offer_id) do update
    /* Re-applying after a rejection is allowed; a live enrolment is untouched. */
    set status  = case when public.affiliate_enrollments.status = 'rejected'
                       then excluded.status else public.affiliate_enrollments.status end,
        pitch   = coalesce(excluded.pitch, public.affiliate_enrollments.pitch)
  returning * into v_row;

  return jsonb_build_object('ok', true, 'enrollment', to_jsonb(v_row));
end;
$$;

revoke all on function public.affiliate_apply_offer(text, text) from public, anon;
grant execute on function public.affiliate_apply_offer(text, text) to authenticated;

-- ----------------------------------------------------------------- click ---
-- Callable by anybody, because a link is clicked by someone with no account.
-- It writes one thin row and can move no money. Repeat clicks from the same
-- visitor on the same offer inside a minute are dropped, so a page refresh or
-- a bot loop does not inflate anyone's numbers.

create or replace function public.affiliate_track_click(
  p_code        text,
  p_offer_slug  text default null,
  p_visitor_key text default null,
  p_landed_on   text default null,
  p_referrer    text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_partner_id uuid;
  v_offer_id   uuid;
  v_visitor    text := left(coalesce(nullif(btrim(p_visitor_key), ''), 'anon'), 64);
begin
  select id into v_partner_id from public.affiliate_partners
  where lower(code) = lower(btrim(coalesce(p_code, ''))) and status = 'active';
  if v_partner_id is null then
    return jsonb_build_object('ok', false);
  end if;

  if p_offer_slug is not null and btrim(p_offer_slug) <> '' then
    select id into v_offer_id from public.affiliate_offers
    where slug = p_offer_slug and active = true;
  end if;

  if exists (
    select 1 from public.affiliate_clicks
    where visitor_key = v_visitor
      and partner_id = v_partner_id
      and coalesce(offer_id::text, '') = coalesce(v_offer_id::text, '')
      and created_at > now() - interval '1 minute'
  ) then
    return jsonb_build_object('ok', true, 'deduped', true);
  end if;

  insert into public.affiliate_clicks (partner_id, offer_id, visitor_key, landed_on, referrer)
  values (v_partner_id, v_offer_id, v_visitor, left(p_landed_on, 300), left(p_referrer, 300));

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.affiliate_track_click(text, text, text, text, text) from public;
grant execute on function public.affiliate_track_click(text, text, text, text, text) to anon, authenticated;

-- ------------------------------------------------------- validate a code ---
-- Used by checkout before it stamps an attribution onto a payment. Returns the
-- ids to record, or a reason it will not be honoured. Deliberately says
-- nothing about the partner beyond what the buyer already sees.

create or replace function public.affiliate_resolve(
  p_code       text,
  p_offer_slug text default null,
  p_buyer_id   uuid default null
)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_partner public.affiliate_partners;
  v_offer   public.affiliate_offers;
begin
  select * into v_partner from public.affiliate_partners
  where lower(code) = lower(btrim(coalesce(p_code, ''))) and status = 'active';
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_code');
  end if;

  /* Nobody earns commission on their own purchase. */
  if p_buyer_id is not null and p_buyer_id = v_partner.user_id then
    return jsonb_build_object('ok', false, 'reason', 'self_referral');
  end if;

  if p_offer_slug is not null and btrim(p_offer_slug) <> '' then
    select * into v_offer from public.affiliate_offers where slug = p_offer_slug and active = true;
    if not found then
      return jsonb_build_object('ok', false, 'reason', 'offer_inactive');
    end if;
    if not exists (
      select 1 from public.affiliate_enrollments e
      where e.partner_id = v_partner.id and e.offer_id = v_offer.id and e.status = 'approved'
    ) then
      return jsonb_build_object('ok', false, 'reason', 'not_enrolled');
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'partner_id', v_partner.id,
    'code', v_partner.code,
    'offer_id', v_offer.id,
    'offer_slug', v_offer.slug
  );
end;
$$;

/* Supabase default privileges grant EXECUTE on every new function to anon and
 authenticated. Revoking from `public` does NOT undo a grant to a named role,
 so anon has to be named explicitly — otherwise this becomes an oracle for
 testing whether an affiliate code exists. */
revoke all on function public.affiliate_resolve(text, text, uuid) from public, anon;
grant execute on function public.affiliate_resolve(text, text, uuid) to authenticated, service_role;

-- --------------------------------------------------------------- capture ---
-- The only path that creates money, and it is reachable only by the service
-- role. It takes a payment id and derives everything else from rows the
-- platform already trusts: no amount, rate or partner arrives as an argument.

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
  v_rate_k   text;
  v_rate_v   numeric(10,2);
  v_comm     numeric(12,2);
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

  /* Idempotent: the unique index would reject a second row anyway, but saying
     so plainly beats surfacing a constraint violation to a webhook retry. */
  if exists (select 1 from public.affiliate_conversions where payment_id = p_payment_id) then
    return jsonb_build_object('ok', true, 'already', true);
  end if;

  v_meta := coalesce(v_pay.meta, '{}'::jsonb) -> 'affiliate';
  v_code := nullif(btrim(coalesce(v_meta ->> 'code', '')), '');
  v_slug := nullif(btrim(coalesce(v_meta ->> 'offer', '')), '');
  if v_code is null then
    return jsonb_build_object('ok', false, 'reason', 'no_attribution');
  end if;

  select * into v_partner from public.affiliate_partners
  where lower(code) = lower(v_code) and status = 'active';
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'partner_inactive');
  end if;
  if v_pay.user_id is not null and v_pay.user_id = v_partner.user_id then
    return jsonb_build_object('ok', false, 'reason', 'self_referral');
  end if;

  /* Prefer the offer named at checkout; otherwise the membership offer that
     matches the plan actually bought. */
  if v_slug is not null then
    select * into v_offer from public.affiliate_offers where slug = v_slug;
  end if;
  if v_offer.id is null and v_pay.plan_key is not null then
    select * into v_offer from public.affiliate_offers
    where kind = 'membership' and plan_key = v_pay.plan_key and active = true
    order by sort_order limit 1;
  end if;
  if v_offer.id is null then
    return jsonb_build_object('ok', false, 'reason', 'no_offer');
  end if;

  if not exists (
    select 1 from public.affiliate_enrollments e
    where e.partner_id = v_partner.id and e.offer_id = v_offer.id and e.status = 'approved'
  ) then
    return jsonb_build_object('ok', false, 'reason', 'not_enrolled');
  end if;

  v_rate_k := v_offer.commission_kind;
  v_rate_v := v_offer.commission_value;
  v_comm := case when v_rate_k = 'percent'
                 then round(v_pay.amount_inr * v_rate_v / 100.0, 2)
                 else least(v_rate_v, v_pay.amount_inr) end;

  insert into public.affiliate_conversions (
    partner_id, offer_id, buyer_id, source, payment_id,
    sale_amount_inr, commission_inr, rate_kind, rate_value, status, mature_at
  ) values (
    v_partner.id, v_offer.id, v_pay.user_id, 'payment', v_pay.id,
    v_pay.amount_inr, v_comm, v_rate_k, v_rate_v, 'pending',
    now() + make_interval(days => v_offer.hold_days)
  )
  on conflict (payment_id) where payment_id is not null do nothing
  returning id into v_conv_id;

  if v_conv_id is null then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  return jsonb_build_object('ok', true, 'conversion_id', v_conv_id, 'commission_inr', v_comm);
end;
$$;

revoke all on function public.affiliate_capture_payment(uuid) from public, anon, authenticated;
grant execute on function public.affiliate_capture_payment(uuid) to service_role;

-- --------------------------------------------------------- request payout --

create or replace function public.affiliate_request_payout(p_amount numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid       uuid := auth.uid();
  v_partner   public.affiliate_partners;
  v_available numeric(12,2);
  /* ₹1,000. The international norm of $50 sounds modest and would mean a
     partner who sold two event tickets never gets paid at all. */
  v_min       numeric(12,2) := 1000;
  v_address   text;
  v_id        uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Sign in first');
  end if;

  select * into v_partner from public.affiliate_partners where user_id = v_uid;
  if not found or v_partner.status <> 'active' then
    return jsonb_build_object('ok', false, 'error', 'Your affiliate account is not active');
  end if;

  v_address := case when v_partner.payout_method = 'upi'
                    then nullif(btrim(coalesce(v_partner.payout_upi, '')), '')
                    else nullif(btrim(coalesce(v_partner.payout_bank_acc, '')), '') end;
  if v_address is null then
    return jsonb_build_object('ok', false, 'error', 'Add your payout details first');
  end if;

  select available_inr into v_available from public.affiliate_balances where partner_id = v_partner.id;
  v_available := coalesce(v_available, 0);

  if p_amount is null or p_amount <= 0 then
    return jsonb_build_object('ok', false, 'error', 'Enter an amount');
  end if;
  if p_amount < v_min then
    return jsonb_build_object('ok', false, 'error', format('Minimum payout is ₹%s', v_min::int));
  end if;
  if p_amount > v_available then
    return jsonb_build_object('ok', false, 'error',
      format('You can withdraw up to ₹%s right now', round(v_available)::int));
  end if;

  insert into public.affiliate_payouts (partner_id, amount_inr, channel, address)
  values (v_partner.id, round(p_amount, 2), v_partner.payout_method, v_address)
  returning id into v_id;

  return jsonb_build_object('ok', true, 'payout_id', v_id);
end;
$$;

revoke all on function public.affiliate_request_payout(numeric) from public, anon;
grant execute on function public.affiliate_request_payout(numeric) to authenticated;

-- ---------------------------------------------------------- staff actions --

create or replace function public.affiliate_staff_set_partner_status(
  p_partner_id uuid, p_status text, p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_staff() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_status not in ('pending', 'active', 'suspended', 'rejected') then
    return jsonb_build_object('ok', false, 'error', 'Unknown status');
  end if;

  update public.affiliate_partners
  set status      = p_status,
      status_note = p_note,
      approved_at = case when p_status = 'active' then coalesce(approved_at, now()) else approved_at end,
      approved_by = case when p_status = 'active' then coalesce(approved_by, auth.uid()) else approved_by end,
      updated_at  = now()
  where id = p_partner_id;

  return jsonb_build_object('ok', found);
end;
$$;

create or replace function public.affiliate_staff_decide_enrollment(
  p_enrollment_id uuid, p_status text, p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_staff() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_status not in ('pending', 'approved', 'rejected', 'paused') then
    return jsonb_build_object('ok', false, 'error', 'Unknown status');
  end if;

  update public.affiliate_enrollments
  set status = p_status, decision_note = p_note, decided_at = now(), decided_by = auth.uid()
  where id = p_enrollment_id;

  return jsonb_build_object('ok', found);
end;
$$;

/* Approving is what turns a pending credit into money the partner can draw;
   reversing is the refund path. Neither ever edits an amount. */
create or replace function public.affiliate_staff_set_conversion_status(
  p_conversion_id uuid, p_status text, p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_staff() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_status not in ('pending', 'approved', 'reversed') then
    return jsonb_build_object('ok', false, 'error', 'Unknown status');
  end if;

  update public.affiliate_conversions
  set status      = p_status,
      note        = coalesce(p_note, note),
      approved_at = case when p_status = 'approved' then coalesce(approved_at, now()) else approved_at end,
      reversed_at = case when p_status = 'reversed' then now() else null end
  where id = p_conversion_id
    and status <> 'paid';   -- settled money is not re-decided here

  return jsonb_build_object('ok', found);
end;
$$;

/* A sale the platform never saw — an external payment link. Staff assert it,
   and the row records that a human did so. */
create or replace function public.affiliate_staff_add_conversion(
  p_partner_code text,
  p_offer_slug   text,
  p_sale_amount  numeric,
  p_external_ref text,
  p_note         text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_partner public.affiliate_partners;
  v_offer   public.affiliate_offers;
  v_comm    numeric(12,2);
  v_id      uuid;
begin
  if not public.is_platform_staff() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_sale_amount is null or p_sale_amount <= 0 then
    return jsonb_build_object('ok', false, 'error', 'Enter the sale amount');
  end if;

  select * into v_partner from public.affiliate_partners where lower(code) = lower(btrim(p_partner_code));
  if not found then return jsonb_build_object('ok', false, 'error', 'No partner with that code'); end if;

  select * into v_offer from public.affiliate_offers where slug = p_offer_slug;
  if not found then return jsonb_build_object('ok', false, 'error', 'No such offer'); end if;

  v_comm := case when v_offer.commission_kind = 'percent'
                 then round(p_sale_amount * v_offer.commission_value / 100.0, 2)
                 else least(v_offer.commission_value, p_sale_amount) end;

  insert into public.affiliate_conversions (
    partner_id, offer_id, source, external_ref, sale_amount_inr,
    commission_inr, rate_kind, rate_value, status, note
  ) values (
    v_partner.id, v_offer.id, 'manual', nullif(btrim(coalesce(p_external_ref, '')), ''),
    p_sale_amount, v_comm, v_offer.commission_kind, v_offer.commission_value, 'approved', p_note
  )
  on conflict do nothing
  returning id into v_id;

  if v_id is null then
    return jsonb_build_object('ok', false, 'error', 'That reference is already recorded for this offer');
  end if;
  return jsonb_build_object('ok', true, 'conversion_id', v_id, 'commission_inr', v_comm);
end;
$$;

/* Settling marks the credits it covers as paid, so the same earnings cannot be
   drawn twice. TDS is recorded rather than computed: the rate depends on the
   partner's PAN status and is a finance decision, not a schema one. */
create or replace function public.affiliate_staff_settle_payout(
  p_payout_id uuid,
  p_status    text,
  p_reference text default null,
  p_tds       numeric default 0,
  p_reason    text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payout public.affiliate_payouts;
  v_left   numeric(12,2);
  r        record;
begin
  if not public.is_platform_staff() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_status not in ('processing', 'paid', 'rejected') then
    return jsonb_build_object('ok', false, 'error', 'Unknown status');
  end if;

  select * into v_payout from public.affiliate_payouts where id = p_payout_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'No such payout'); end if;
  if v_payout.status = 'paid' then
    return jsonb_build_object('ok', false, 'error', 'Already settled');
  end if;

  update public.affiliate_payouts
  set status        = p_status,
      reference     = coalesce(p_reference, reference),
      tds_inr       = case when p_status = 'paid' then coalesce(p_tds, 0) else tds_inr end,
      net_paid_inr  = case when p_status = 'paid' then amount_inr - coalesce(p_tds, 0) else net_paid_inr end,
      reject_reason = case when p_status = 'rejected' then p_reason else null end,
      processed_at  = case when p_status in ('paid', 'rejected') then now() else processed_at end,
      processed_by  = auth.uid()
  where id = p_payout_id;

  if p_status = 'paid' then
    v_left := v_payout.amount_inr;
    for r in
      select id, commission_inr from public.affiliate_conversions
      where partner_id = v_payout.partner_id and status = 'approved'
      order by created_at
    loop
      exit when v_left <= 0;
      update public.affiliate_conversions
      set status = 'paid', payout_id = p_payout_id
      where id = r.id;
      v_left := v_left - r.commission_inr;
    end loop;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.affiliate_staff_set_partner_status(uuid, text, text)          from public, anon;
revoke all on function public.affiliate_staff_decide_enrollment(uuid, text, text)           from public, anon;
revoke all on function public.affiliate_staff_set_conversion_status(uuid, text, text)       from public, anon;
revoke all on function public.affiliate_staff_add_conversion(text, text, numeric, text, text) from public, anon;
revoke all on function public.affiliate_staff_settle_payout(uuid, text, text, numeric, text) from public, anon;

grant execute on function public.affiliate_staff_set_partner_status(uuid, text, text)          to authenticated;
grant execute on function public.affiliate_staff_decide_enrollment(uuid, text, text)           to authenticated;
grant execute on function public.affiliate_staff_set_conversion_status(uuid, text, text)       to authenticated;
grant execute on function public.affiliate_staff_add_conversion(text, text, numeric, text, text) to authenticated;
grant execute on function public.affiliate_staff_settle_payout(uuid, text, text, numeric, text) to authenticated;

-- ------------------------------------------------------- retire 0161's RPC --
-- It took the sale amount as an argument and was callable by anon. Nothing may
-- keep a reference to it.
drop function if exists public.record_affiliate_conversion(text, text, text, numeric, uuid, text);
drop function if exists public.get_or_create_affiliate_partner(uuid);
