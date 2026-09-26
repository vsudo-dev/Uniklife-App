"use client";

/**
 * "Sell N and you earn ₹X" — worked out while they move the slider.
 *
 * WHY THIS EXISTS
 *
 * A commission line like "20% for 6 months" is a rate, not an answer. The
 * question a partner is actually asking is whether this is worth their evening,
 * and that question has a number in it. Letting them set the number themselves
 * — and watching the total move — is the difference between reading a rate and
 * deciding to sell something.
 *
 * WHY THE ARITHMETIC HERE IS ONLY MULTIPLICATION
 *
 * Everything about the rate — percent versus flat, the per-sale cap, what a
 * recurring offer pays on the first payment — is decided by `estimatedEarning`
 * in the data layer, and this component multiplies its answer by a count. That
 * is deliberate: a second implementation of the rate maths is a second answer
 * to "what am I owed", and the partner finds the disagreement before we do.
 *
 * WHAT IT REFUSES TO GUESS
 *
 * An offer whose per-sale commission is zero — a percentage of a price that is
 * not set on the platform, which is most off-platform course and event offers —
 * gets a sentence instead of a calculator. Multiplying zero by twenty sales and
 * showing ₹0 beside "you earn" is worse than saying nothing.
 *
 * Renewals are named, never multiplied. The ledger credits a renewal when the
 * renewal is actually paid; predicting six of them on a slider would be putting
 * a number on the screen that nothing has agreed to pay.
 */

import { useId, useState } from "react";
import { Sliders } from "@/components/ui/icons";
import {
  commissionLabel,
  estimatedEarning,
  formatInr,
  type AffiliateOffer,
} from "@/lib/affiliates";
import { cn } from "@/lib/utils";

/** Far enough to be motivating, near enough that the number stays believable. */
const MAX_SALES = 50;
const DEFAULT_SALES = 5;

export function OfferCalculator({
  offer,
  className,
}: {
  offer: AffiliateOffer;
  className?: string;
}) {
  const [sales, setSales] = useState(DEFAULT_SALES);
  const id = useId();

  const perSale = estimatedEarning(offer);

  if (perSale <= 0) {
    return (
      <div className={cn("rounded-xl bg-card-2 px-3 py-2.5", className)}>
        <p className="text-[11.5px] leading-relaxed text-ink-3">
          This offer pays {commissionLabel(offer)}, and the sale price is set at checkout rather than
          listed here — so what one sale pays you is known once it is sold, and it lands in your
          earnings the same day.
        </p>
      </div>
    );
  }

  const n = Math.min(Math.max(sales, 1), MAX_SALES);
  const total = perSale * n;
  const recurring =
    (offer.kind === "membership" || offer.kind === "programme") && offer.recurringMonths !== 0;

  return (
    <div className={cn("rounded-xl border border-line bg-card-2 px-3 py-2.5", className)}>
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-ink-3"
        >
          <Sliders className="size-3" /> If you sell
        </label>
        <div className="flex items-center gap-1.5">
          <input
            id={`${id}-n`}
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_SALES}
            value={n}
            onChange={(e) => {
              const v = Number(e.target.value);
              setSales(Number.isFinite(v) ? Math.min(Math.max(Math.round(v), 1), MAX_SALES) : 1);
            }}
            aria-label={`Sales of ${offer.title} to work out`}
            className="w-14 rounded-lg border border-line bg-card px-2 py-1 text-center text-[13px] font-bold tabular-nums text-ink outline-none focus:border-brand"
          />
          <span className="text-[11.5px] font-semibold text-ink-3">{n === 1 ? "sale" : "sales"}</span>
        </div>
      </div>

      <input
        id={id}
        type="range"
        min={1}
        max={MAX_SALES}
        step={1}
        value={n}
        onChange={(e) => setSales(Number(e.target.value))}
        aria-label={`Number of sales of ${offer.title}`}
        className="mt-2 h-1.5 w-full accent-[var(--brand)]"
      />

      <p className="mt-2 text-[12.5px] leading-snug text-ink-2">
        Sell <span className="font-bold tabular-nums text-ink">{n}</span> and you earn{" "}
        <span className="text-[15px] font-extrabold tabular-nums tracking-tight text-brand">
          {formatInr(total)}
        </span>
      </p>
      <p className="mt-0.5 text-[11px] text-ink-3">
        {n} × {formatInr(perSale)} a sale
        {offer.maxCommissionInr != null && ` · capped at ${formatInr(offer.maxCommissionInr)} per sale`}
        {recurring && " · renewals pay again on top of this"}
      </p>
    </div>
  );
}
