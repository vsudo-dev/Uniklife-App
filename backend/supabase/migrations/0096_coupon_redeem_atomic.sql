-- Coupon redemption, once and only once.
--
-- Three code paths redeem a coupon (checkout's zero-amount branch, verify-payment,
-- and payments-webhook) and each did the same read-modify-write:
--
--     select uses from billing_coupons where id = ?
--     update billing_coupons set uses = <read value> + 1 where id = ?
--
-- Two problems with that. It loses increments under any concurrency — two people
-- redeeming at the same moment both read 4 and both write 5 — which quietly breaks
-- max_uses, the one thing the counter exists to enforce. And verify-payment and the
-- webhook can both fire for the same payment (the browser confirms, then Razorpay's
-- webhook arrives), so the same redemption could be counted twice.
--
-- The unique index makes the second impossible at the storage layer, and the
-- function makes the increment atomic and conditional on the insert actually having
-- happened. Callers get a boolean: true if this call is what redeemed it.

-- One redemption row per (coupon, payment). Existing duplicates would block this,
-- so they are collapsed first — keeping the earliest, which is the one whose
-- payment actually granted the plan.
delete from public.coupon_redemptions r
using public.coupon_redemptions keep
where r.coupon_id = keep.coupon_id
  and r.payment_id = keep.payment_id
  and r.payment_id is not null
  and keep.created_at < r.created_at;

create unique index if not exists coupon_redemptions_coupon_payment_uq
  on public.coupon_redemptions (coupon_id, payment_id)
  where payment_id is not null;

create or replace function public.p_coupon_redeem(
  p_coupon  uuid,
  p_user    uuid,
  p_email   text,
  p_plan    text,
  p_payment uuid
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inserted uuid;
begin
  if p_coupon is null or p_payment is null then
    return false;
  end if;

  insert into public.coupon_redemptions (coupon_id, user_id, email, plan_key, payment_id)
  values (p_coupon, p_user, p_email, p_plan, p_payment)
  on conflict (coupon_id, payment_id) where payment_id is not null do nothing
  returning id into v_inserted;

  -- Already redeemed for this payment: the webhook and verify-payment raced, or a
  -- retry arrived. Not an error, and emphatically not a second increment.
  if v_inserted is null then
    return false;
  end if;

  -- Atomic: reads and writes in one statement, so concurrent redemptions cannot
  -- both land on the same value.
  update public.billing_coupons
     set uses = coalesce(uses, 0) + 1,
         updated_at = now()
   where id = p_coupon;

  return true;
end;
$$;

-- Only the server may call this. A client that could would be able to inflate
-- `uses` and burn a coupon's remaining redemptions for everyone else.
revoke all on function public.p_coupon_redeem(uuid, uuid, text, text, uuid) from public;
revoke all on function public.p_coupon_redeem(uuid, uuid, text, text, uuid) from anon, authenticated;
grant execute on function public.p_coupon_redeem(uuid, uuid, text, text, uuid) to service_role;
