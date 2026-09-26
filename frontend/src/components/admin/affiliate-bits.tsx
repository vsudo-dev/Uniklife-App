"use client";

/**
 * Small shared pieces for the affiliate console.
 *
 * Kept out of `referrals-admin.tsx` so the offer editor and the legacy panel can
 * use them without importing the screen that imports them back.
 */

import { useEffect, useState } from "react";
import type { LucideIcon } from "@/components/ui/icons";
import {
  AlertCircle,
  BookOpen,
  Copy,
  Globe2,
  Rocket,
  Star,
  Ticket,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import type { AdminPayoutRow } from "@/lib/affiliates-admin";
import type {
  ConversionStatus,
  EnrollmentStatus,
  OfferKind,
  PartnerStatus,
  PayoutStatus,
} from "@/lib/affiliates";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Pill, type Tone } from "./widgets";

/* ------------------------------------------------------------------ tones -- */

export const PARTNER_TONE: Record<PartnerStatus, Tone> = {
  pending: "warning",
  active: "success",
  suspended: "danger",
  rejected: "muted",
};

export const ENROLLMENT_TONE: Record<EnrollmentStatus, Tone> = {
  pending: "warning",
  approved: "success",
  rejected: "muted",
  paused: "info",
};

export const CONVERSION_TONE: Record<ConversionStatus, Tone> = {
  pending: "warning",
  approved: "success",
  reversed: "danger",
  paid: "brand",
};

export const PAYOUT_TONE: Record<PayoutStatus, Tone> = {
  requested: "warning",
  processing: "info",
  paid: "success",
  rejected: "danger",
};

/* ------------------------------------------------------------------ kinds -- */

/**
 * What each kind of offer is, and what the market research says it should pay.
 *
 * `recommended` and `ceiling` are guidance shown beside the commission field —
 * the only hard rule is the database's own: a percentage over 50 is refused.
 */
export type OfferKindMeta = {
  label: string;
  icon: LucideIcon;
  tone: Tone;
  /** What the partner is actually selling, in one line. */
  blurb: string;
  recommended: number;
  ceiling: number;
  /** Why that band, so the person setting it can disagree knowingly. */
  why: string;
  /** Offers of this kind can pay across renewals. */
  recurring: boolean;
};

export const OFFER_KINDS: Record<OfferKind, OfferKindMeta> = {
  course: {
    label: "Course",
    icon: BookOpen,
    tone: "brand",
    blurb: "A recorded course. Sold once, delivered at no extra cost per seat.",
    recommended: 30,
    ceiling: 50,
    why: "20–40% is the documented norm for recorded course products; 30% matches Teachable, Thinkific and Podia.",
    recurring: false,
  },
  programme: {
    label: "Cohort / programme",
    icon: Rocket,
    tone: "success",
    blurb: "A cohort or coaching programme with mentor hours behind every seat.",
    recommended: 15,
    ceiling: 25,
    why: "Delivery cost rises with each seat, so a course-sized 30–50% band would take the margin with it.",
    recurring: true,
  },
  membership: {
    label: "Membership",
    icon: Star,
    tone: "ai",
    blurb: "A subscription plan. Pays across renewals for the months you set.",
    recommended: 20,
    ceiling: 30,
    why: "20% for 12 months matches Circle's band and Teachable's first-year shape, without unbounded lifetime liability.",
    recurring: true,
  },
  event: {
    label: "Event",
    icon: Ticket,
    tone: "warning",
    blurb: "A ticket. Venue and catering are already spent before the sale.",
    recommended: 10,
    ceiling: 20,
    why: "Events carry real per-head cost against a fixed ticket price — a flat rupee amount per ticket is often the safer choice.",
    recurring: false,
  },
  platform: {
    label: "Platform",
    icon: Globe2,
    tone: "info",
    blurb: "Bringing a seller or creator onto Uniklife itself.",
    recommended: 20,
    ceiling: 20,
    why: "20% of platform fees for 12 months. This one is set by the platform, not by a creator.",
    recurring: true,
  },
};

export function KindBadge({ kind }: { kind: OfferKind }) {
  const meta = OFFER_KINDS[kind] ?? OFFER_KINDS.platform;
  const Icon = meta.icon;
  return (
    <Pill tone={meta.tone}>
      <Icon className="size-3" />
      {meta.label}
    </Pill>
  );
}

/* ------------------------------------------------------------------ dates -- */

export function when(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "2-digit" });
}

export function whenExact(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("en-IN");
}

/**
 * The Indian financial year starts on 1 April, and the ₹20,000 s.194H threshold
 * is measured inside it — so a calendar year would put the crossing on the
 * wrong side of the line for nine months of every twelve.
 */
export function financialYearStart(now: Date = new Date()): Date {
  const year = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return new Date(year, 3, 1);
}

export function financialYearLabel(now: Date = new Date()): string {
  const start = financialYearStart(now).getFullYear();
  return `FY ${start}–${String((start + 1) % 100).padStart(2, "0")}`;
}

/**
 * Commission already settled to this partner in this financial year.
 *
 * Only what this ledger knows: a payout made outside the platform is invisible
 * here, which is exactly why the suggested rate is a suggestion.
 */
export function paidThisFinancialYear(payouts: AdminPayoutRow[], partnerId: string): number {
  const start = financialYearStart().getTime();
  return payouts
    .filter((p) => p.partnerId === partnerId && p.status === "paid")
    .filter((p) => {
      const at = p.processedAt ? new Date(p.processedAt).getTime() : NaN;
      return Number.isNaN(at) ? false : at >= start;
    })
    .reduce((sum, p) => sum + p.amountInr, 0);
}

/* ----------------------------------------------------------------- pieces -- */

/**
 * A read that failed, said out loud.
 *
 * The console this replaced destructured every response and checked none of
 * them, so a permission error and an empty programme looked identical.
 */
export function LoadError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card flex flex-wrap items-start gap-3 border-danger/30 bg-danger/5 p-4">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-danger/10 text-danger">
        <AlertCircle className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-danger">Could not read the programme</p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-ink-2">
          {message}. Nothing below is a real count — treat every figure on this screen as unknown
          until this read succeeds.
        </p>
      </div>
      {onRetry && (
        <button type="button" className={btn("soft", "sm")} onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function CopyValue({ value, label }: { value: string; label?: string }) {
  return (
    <button
      type="button"
      title={`Copy ${label ?? value}`}
      className="inline-flex max-w-full items-center gap-1 text-ink-3 transition hover:text-ink"
      onClick={() => {
        void navigator.clipboard?.writeText(value);
        toast(`${label ?? "Value"} copied`, "info");
      }}
    >
      <span className="truncate font-mono text-[11px]">{value}</span>
      <Copy className="size-3 shrink-0" />
    </button>
  );
}

/** A quiet caption under a form control or a table cell. */
export function Note({ children, tone }: { children: React.ReactNode; tone?: "warning" | "danger" }) {
  return (
    <p
      className={cn(
        "text-[11px] leading-relaxed",
        tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-ink-3",
      )}
    >
      {children}
    </p>
  );
}

/**
 * Approve, reject, suspend, reverse — every one of them writes a note the
 * partner may end up reading, so they all share one dialog.
 */
export function NoteModal({
  open,
  title,
  sub,
  label,
  placeholder,
  confirmLabel,
  danger,
  required,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  sub?: string;
  label: string;
  placeholder?: string;
  confirmLabel: string;
  danger?: boolean;
  /** Refuse to submit an empty note — used where the reason is the point. */
  required?: boolean;
  onClose: () => void;
  onConfirm: (note: string) => Promise<void> | void;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setNote("");
      setBusy(false);
    }
  }, [open]);

  if (!open) return null;

  return (
    <Modal open onClose={onClose} title={title} sub={sub} size="sm">
      <div className="space-y-3">
        <Field label={label} hint={required ? "Required" : "Optional"}>
          <textarea
            className="input min-h-20 resize-y"
            placeholder={placeholder}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={btn("soft", "sm")} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={btn(danger ? "danger" : "primary", "sm")}
            disabled={busy || (required && !note.trim())}
            onClick={async () => {
              setBusy(true);
              await onConfirm(note.trim());
              setBusy(false);
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
