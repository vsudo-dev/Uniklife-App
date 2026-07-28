/* grant — turn a confirmed payment into an active subscription.
 *
 * Two callers reach this, and they race by design:
 *
 *   verify-payment    the browser reports success; gives the customer an instant
 *                     answer, but a closed tab means it never runs
 *   payments-webhook  Razorpay reports success; always runs, but arrives seconds to
 *                     minutes later
 *
 * Both had their own copy of the grant, and the copies had drifted: each recomputed
 * the renewal date as "now + one cycle", which silently discarded the kept renewal
 * date that a prorated same-cycle upgrade depends on. A Pro subscriber paying ₹822
 * for the last 100 days of their year was being handed a fresh full year.
 *
 * Hence one implementation, and the period end travels ON THE PAYMENT (meta.period_end,
 * stamped by checkout) rather than being re-derived here — by the time this runs, the
 * subscription row it was computed from has already been overwritten.
 *
 * Idempotency is the caller's job and is done the only way that is safe under a race:
 * flip `payments.status` from 'pending' to 'success' as a conditional UPDATE and act
 * only if a row came back. Whichever caller loses gets no row and does nothing. This
 * function therefore assumes it is being called exactly once per payment.
 */

// deno-lint-ignore no-explicit-any
type Sb = any;

export type PaidPayment = {
  user_id: string;
  plan_key: string;
  cycle: string;
  coupon_code: string | null;
  email?: string | null;
  meta: Record<string, unknown> | null;
};

/** now + one cycle. Used unless the payment carries a renewal date to preserve. */
function periodEndFrom(cycle: string): string {
  const d = new Date();
  if (cycle === "yearly") d.setFullYear(d.getFullYear() + 1);
  else d.setMonth(d.getMonth() + 1);
  return d.toISOString();
}

/**
 * The renewal date to write.
 *
 * `meta.period_end` is set by checkout only for a same-cycle upgrade, where the
 * customer paid the difference for the days remaining and so must keep the date they
 * already had. Anything else — a new subscription, a renewal, a monthly-to-yearly
 * switch — starts a fresh term.
 *
 * A stale or malformed value falls back to a fresh term rather than being trusted:
 * writing a date in the past would leave the customer paid-up but expired.
 */
function resolvePeriodEnd(payment: PaidPayment): string {
  const carried = payment.meta?.period_end;
  if (typeof carried === "string" && carried) {
    const t = new Date(carried).getTime();
    if (Number.isFinite(t) && t > Date.now()) return new Date(t).toISOString();
  }
  return periodEndFrom(payment.cycle);
}

/**
 * Activate the subscription and redeem the coupon, if any.
 *
 * Call ONLY after a payment has been moved from 'pending' to 'success' by a
 * conditional update that returned a row.
 */
export async function grantFromPayment(
  sb: Sb,
  payment: PaidPayment,
  internalPaymentId: string,
  gatewayVendor = "razorpay",
): Promise<{ periodEnd: string; couponRedeemed: boolean }> {
  const periodEnd = resolvePeriodEnd(payment);

  await sb.from("user_subscriptions").upsert({
    user_id: payment.user_id,
    plan_key: payment.plan_key,
    cycle: payment.cycle,
    status: "active",
    source: "checkout",
    current_period_end: periodEnd,
    coupon_code: payment.coupon_code,
    gateway_vendor: gatewayVendor,
    updated_at: new Date().toISOString(),
  });

  // p_coupon_redeem inserts the redemption and increments `uses` atomically, and
  // returns false if this payment's redemption already existed — so calling it twice
  // cannot double-count against max_uses. See migration 0096.
  let couponRedeemed = false;
  const couponId = payment.meta?.coupon_id ? String(payment.meta.coupon_id) : null;
  if (couponId) {
    const { data } = await sb.rpc("p_coupon_redeem", {
      p_coupon: couponId,
      p_user: payment.user_id,
      p_email: payment.email ?? null,
      p_plan: payment.plan_key,
      p_payment: internalPaymentId,
    });
    couponRedeemed = data === true;
  }

  return { periodEnd, couponRedeemed };
}
