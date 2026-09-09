-- ============================================================================
--  0165 — Make the recurring promise true
--
--  An offer can say "20% for 12 months", and until now the platform paid on the
--  first payment only. The attribution rides on the checkout request, and a
--  renewal is a fresh checkout months later from a browser whose stored code
--  has long since expired — so the second month credited nobody, silently,
--  while the badge on the offer card went on promising twelve.
--
--  A gap between what a programme advertises and what it pays is the thing
--  that ends affiliate programmes. This closes it by remembering the
--  relationship rather than the click: once a buyer has been credited to a
--  partner for an offer, later payments for that same offer are credited to
--  the same partner until the offer's own recurring window runs out.
--
--  Deliberate limits:
--    · The window is counted from the FIRST credited payment, not the latest,
--      so it cannot be extended indefinitely by renewing.
--    · `recurring_months = 0` means first payment only, and is honoured.
--    · An explicit attribution on the new payment still wins. If someone else
--      genuinely re-sold the renewal, last click takes it.
--    · A partner who has since been suspended earns nothing further.
-- ============================================================================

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

  /* Which offer this payment is for, before deciding who gets it. */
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

  /* No code on this payment: it is probably a renewal. Look for the partner
     this buyer was already credited to on this offer, and keep paying them for
     as long as the offer said they would be paid. */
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

      /* Window measured from the first credited payment, so renewing cannot
         extend it. Null months means for as long as they stay. */
      if v_offer.recurring_months is not null then
        if v_offer.recurring_months = 0
           or v_first is null
           or now() > v_first + make_interval(months => v_offer.recurring_months) then
          return jsonb_build_object('ok', false, 'reason', 'recurring_window_closed');
        end if;
      end if;
      v_source := 'webhook';   -- credited by relationship, not by a fresh click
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

  insert into public.affiliate_conversions (
    partner_id, offer_id, buyer_id, source, payment_id,
    sale_amount_inr, commission_inr, rate_kind, rate_value, status, mature_at
  ) values (
    v_partner.id, v_offer.id, v_pay.user_id, v_source, v_pay.id,
    v_pay.amount_inr, v_comm, v_rate_k, v_rate_v, 'pending',
    now() + make_interval(days => v_offer.hold_days)
  )
  on conflict (payment_id) where payment_id is not null do nothing
  returning id into v_conv_id;

  if v_conv_id is null then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  return jsonb_build_object(
    'ok', true, 'conversion_id', v_conv_id, 'commission_inr', v_comm, 'source', v_source
  );
end;
$$;

revoke all on function public.affiliate_capture_payment(uuid) from public, anon, authenticated;
grant execute on function public.affiliate_capture_payment(uuid) to service_role;
