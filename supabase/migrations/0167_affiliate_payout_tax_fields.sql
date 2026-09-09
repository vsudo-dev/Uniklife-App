-- ============================================================================
--  0167 — Record the tax rate that was actually applied, and the GST component
--
--  0162 added `tds_rate_pct` and `gst_inr` to `affiliate_payouts`, with a
--  comment explaining that the rate must be recorded per payout so a partner's
--  statement reconciles with their Form 26AS and so a later rate change cannot
--  silently rewrite history. Then 0163's settle function wrote neither.
--
--  The console had to infer the rate back out of `tds_inr / amount_inr`, which
--  is the exact fragility the column existed to avoid: it is wrong the moment a
--  payout is partially adjusted, and it cannot distinguish "0% because under
--  the ₹20,000 threshold" from "0% because nobody entered anything".
--
--  GST is the other half. A partner registered under GST invoices commission
--  plus 18%; one who is not, invoices commission alone. Whether that applies is
--  a finance decision per partner, so it is entered rather than computed — but
--  it has to be storable, and it was not.
-- ============================================================================

create or replace function public.affiliate_staff_settle_payout(
  p_payout_id uuid,
  p_status    text,
  p_reference text default null,
  p_tds       numeric default 0,
  p_reason    text default null,
  p_tds_rate  numeric default null,
  p_gst       numeric default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payout public.affiliate_payouts;
  v_rate   numeric(5,2);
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

  /* Prefer the rate the person actually chose. Derive it only as a fallback,
     and only when there is something to derive it from. */
  v_rate := coalesce(
    p_tds_rate,
    case when coalesce(v_payout.amount_inr, 0) > 0 and coalesce(p_tds, 0) > 0
         then round(coalesce(p_tds, 0) * 100.0 / v_payout.amount_inr, 2)
         else 0 end
  );

  update public.affiliate_payouts
  set status        = p_status,
      reference     = coalesce(p_reference, reference),
      tds_inr       = case when p_status = 'paid' then coalesce(p_tds, 0) else tds_inr end,
      tds_rate_pct  = case when p_status = 'paid' then v_rate else tds_rate_pct end,
      gst_inr       = case when p_status = 'paid' then coalesce(p_gst, 0) else gst_inr end,
      /* What actually leaves the account: commission, less tax withheld, plus
         GST the partner is entitled to charge on their invoice. */
      net_paid_inr  = case when p_status = 'paid'
                           then amount_inr - coalesce(p_tds, 0) + coalesce(p_gst, 0)
                           else net_paid_inr end,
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

  return jsonb_build_object('ok', true, 'tds_rate_pct', v_rate);
end;
$$;

/* The old five-argument signature would otherwise linger and still be callable,
   quietly writing neither of the new columns. */
drop function if exists public.affiliate_staff_settle_payout(uuid, text, text, numeric, text);

revoke all on function public.affiliate_staff_settle_payout(uuid, text, text, numeric, text, numeric, numeric)
  from public, anon;
grant execute on function public.affiliate_staff_settle_payout(uuid, text, text, numeric, text, numeric, numeric)
  to authenticated;
