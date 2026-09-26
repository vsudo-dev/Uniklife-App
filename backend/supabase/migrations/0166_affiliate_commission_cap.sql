-- ============================================================================
--  0166 — A ceiling on what one sale can pay
--
--  Indian course and programme prices span ₹499 to ₹3,00,000 on the same
--  platform. A percentage with no upper bound means one fraudulent or mistaken
--  high-ticket sale can owe more than a month of real commission put together,
--  and the ledger will be perfectly correct about it.
--
--  So an offer may carry a maximum rupee value per conversion. Null means no
--  ceiling, which is the right default for a ₹499 membership where a cap would
--  only be noise.
--
--  ON GST, WHICH IS NOT A PROBLEM HERE — YET
--
--  The research recommends commission be computed on value excluding GST.
--  Checkout does not add GST: `payments.amount_inr` is the plan price after any
--  coupon and nothing else, so the base is already net of discount and free of
--  tax. `subscription_plans.gst_percentage` exists but is not applied at
--  checkout. If that changes, the commission base must change with it, and this
--  comment is where to start looking.
-- ============================================================================

alter table public.affiliate_offers
  add column if not exists max_commission_inr numeric(12,2)
    check (max_commission_inr is null or max_commission_inr > 0);

comment on column public.affiliate_offers.max_commission_inr is
  'Most one conversion may pay, in rupees. Null = uncapped. Guards against a single high-ticket sale owing more than the programme can absorb.';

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
  v_first    timestamptz;
  v_rate_k   text;
  v_rate_v   numeric(10,2);
  v_comm     numeric(12,2);
  v_capped   boolean := false;
  v_conv_id  uuid;
  v_source   text := 'payment';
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

  if v_code is not null then
    select * into v_partner from public.affiliate_partners
    where lower(code) = lower(v_code) and status = 'active';
  end if;

  /* A renewal carries no code. Keep paying whoever earned the first one, for
     as long as the offer promised, measured from that first credit. */
  if v_partner.id is null and v_pay.user_id is not null then
    select p.* into v_partner
    from public.affiliate_conversions c
    join public.affiliate_partners p on p.id = c.partner_id
    where c.buyer_id = v_pay.user_id
      and c.offer_id = v_offer.id
      and c.status <> 'reversed'
      and p.status = 'active'
    order by c.created_at
    limit 1;

    if v_partner.id is not null then
      select min(created_at) into v_first
      from public.affiliate_conversions
      where buyer_id = v_pay.user_id and offer_id = v_offer.id and status <> 'reversed';

      if v_offer.recurring_months is not null then
        if v_offer.recurring_months = 0
           or v_first is null
           or now() > v_first + make_interval(months => v_offer.recurring_months) then
          return jsonb_build_object('ok', false, 'reason', 'recurring_window_closed');
        end if;
      end if;
      v_source := 'webhook';
    end if;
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

  v_rate_k := v_offer.commission_kind;
  v_rate_v := v_offer.commission_value;
  v_comm := case when v_rate_k = 'percent'
                 then round(v_pay.amount_inr * v_rate_v / 100.0, 2)
                 else least(v_rate_v, v_pay.amount_inr) end;

  /* The ceiling, applied last and recorded, so a partner asking why they were
     paid less than the rate says has an answer on the row itself. */
  if v_offer.max_commission_inr is not null and v_comm > v_offer.max_commission_inr then
    v_comm := v_offer.max_commission_inr;
    v_capped := true;
  end if;

  insert into public.affiliate_conversions (
    partner_id, offer_id, buyer_id, source, payment_id,
    sale_amount_inr, commission_inr, rate_kind, rate_value, status, mature_at, note
  ) values (
    v_partner.id, v_offer.id, v_pay.user_id, v_source, v_pay.id,
    v_pay.amount_inr, v_comm, v_rate_k, v_rate_v, 'pending',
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
    'source', v_source, 'capped', v_capped
  );
end;
$$;

revoke all on function public.affiliate_capture_payment(uuid) from public, anon, authenticated;
grant execute on function public.affiliate_capture_payment(uuid) to service_role;

/* The same ceiling on a staff-entered sale, so the two paths cannot disagree. */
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
  v_capped  boolean := false;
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

  if v_offer.max_commission_inr is not null and v_comm > v_offer.max_commission_inr then
    v_comm := v_offer.max_commission_inr;
    v_capped := true;
  end if;

  insert into public.affiliate_conversions (
    partner_id, offer_id, source, external_ref, sale_amount_inr,
    commission_inr, rate_kind, rate_value, status, note
  ) values (
    v_partner.id, v_offer.id, 'manual', nullif(btrim(coalesce(p_external_ref, '')), ''),
    p_sale_amount, v_comm, v_offer.commission_kind, v_offer.commission_value, 'approved',
    trim(both ' ' from coalesce(p_note, '') ||
      case when v_capped then format(' (capped at ₹%s)', v_offer.max_commission_inr) else '' end)
  )
  on conflict do nothing
  returning id into v_id;

  if v_id is null then
    return jsonb_build_object('ok', false, 'error', 'That reference is already recorded for this offer');
  end if;
  return jsonb_build_object('ok', true, 'conversion_id', v_id, 'commission_inr', v_comm, 'capped', v_capped);
end;
$$;

revoke all on function public.affiliate_staff_add_conversion(text, text, numeric, text, text) from public, anon;
grant execute on function public.affiliate_staff_add_conversion(text, text, numeric, text, text) to authenticated;
