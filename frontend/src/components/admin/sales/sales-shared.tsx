"use client";

/**
 * Small pieces shared by the Pricing & commission and Sales tabs.

 */

import { JOURNEY_STAGES } from "@/lib/uniklife";
import { formatInr } from "@/lib/affiliates";

import type { PaymentMethod } from "@/lib/purchases";

export type CommissionKind = "percent" | "flat";
export type PayMethod = PaymentMethod;

export const PAY_METHODS: { id: PayMethod; label: string }[] = [
  { id: "upi", label: "UPI" },
  { id: "bank", label: "Bank transfer" },
  { id: "cash", label: "Cash" },
  { id: "card", label: "Card (offline terminal)" },
  { id: "other", label: "Other" },
];

/** What one sale pays the affiliate, given the offer's commission rule. */
export function commissionFor(
  priceInr: number,
  kind: CommissionKind,
  value: number,
  capInr: number | null,
): number {
  const raw = kind === "flat" ? value : Math.round((priceInr * value) / 100);
  const bounded = Math.max(0, Math.min(raw, priceInr || raw));
  return capInr && capInr > 0 ? Math.min(bounded, capInr) : bounded;
}

export function exampleLine(
  priceInr: number,
  kind: CommissionKind,
  value: number,
  capInr: number | null,
): string {
  if (!priceInr) return "Free — no sale, no commission.";
  return `Affiliate earns ${formatInr(commissionFor(priceInr, kind, value, capInr))} on a ${formatInr(priceInr)} sale`;
}

export function LevelChip({ level }: { level: string | null | undefined }) {
  const key = String(level ?? "").toLowerCase();
  const stage = JOURNEY_STAGES.find((s) => s.key === key || s.code.toLowerCase() === key);
  if (!stage) return <span className="text-[12px] text-ink-3">{level || "—"}</span>;
  return (
    <span
      className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold text-white"
      style={{ backgroundColor: stage.color }}
    >
      {stage.code}
    </span>
  );
}

