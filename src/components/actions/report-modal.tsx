"use client";

import { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  Ban,
  Building2,
  CheckCircle2,
  Flag,
  Loader2,
  MessageSquareWarning,
  ShieldAlert,
  Sparkles,
  Star,
} from "lucide-react";
import { Field, Modal } from "@/components/ui/modal";
import { btn } from "@/components/ui/button";
import {
  submitReport,
  type ReportSubjectType,
} from "@/lib/moderation";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type Reason = {
  id: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  tone: string;
};

const REASONS: Reason[] = [
  {
    id: "scam",
    label: "Scam or fraud",
    hint: "Phishing, advance-fee scams, fake payment",
    icon: ShieldAlert,
    tone: "text-danger bg-danger/10",
  },
  {
    id: "spam",
    label: "Spam",
    hint: "Unwanted promo, repetitive, or bot content",
    icon: Ban,
    tone: "text-warning bg-warning/10",
  },
  {
    id: "fake_business",
    label: "Fake business or product",
    hint: "Impersonation or misleading listings",
    icon: Building2,
    tone: "text-market bg-market/10",
  },
  {
    id: "inappropriate",
    label: "Inappropriate content",
    hint: "Harassment, hate, or adult material",
    icon: AlertTriangle,
    tone: "text-events bg-events/10",
  },
  {
    id: "copyright",
    label: "Copyright violation",
    hint: "Stolen images, brand assets, or copy",
    icon: Flag,
    tone: "text-brand bg-brand/10",
  },
  {
    id: "fake_reviews",
    label: "Fake reviews",
    hint: "Paid or fabricated ratings / social proof",
    icon: Star,
    tone: "text-gold bg-gold/10",
  },
  {
    id: "other",
    label: "Something else",
    hint: "Tell us more in the details below",
    icon: MessageSquareWarning,
    tone: "text-ink-2 bg-card-2",
  },
];

export function ReportModal({
  open,
  onClose,
  subject,
  subjectType = "post",
  subjectId,
  subjectLabel,
  metadata,
}: {
  open: boolean;
  onClose: () => void;
  /** Short human label shown in the header (e.g. author name). */
  subject: string;
  subjectType?: ReportSubjectType;
  subjectId?: string;
  /** Longer label stored for moderators (post preview, etc.). */
  subjectLabel?: string;
  metadata?: Record<string, unknown>;
}) {
  const authUser = useStore((s) => s.authUser);
  const [reasonId, setReasonId] = useState<string | null>(null);
  const [detail, setDetail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!open) return;
    setReasonId(null);
    setDetail("");
    setBusy(false);
    setDone(false);
  }, [open]);

  async function submit() {
    if (!reasonId || busy) return;
    if (!authUser?.id) {
      toast("Sign in to report content", "info");
      return;
    }
    if (!subjectId) {
      toast("Cannot report this item", "danger");
      return;
    }

    const reason = REASONS.find((r) => r.id === reasonId);
    setBusy(true);
    const { error } = await submitReport({
      subjectType,
      subjectId,
      reason: reason?.label ?? reasonId,
      detail: detail.trim() || undefined,
      subjectLabel: subjectLabel || subject,
      metadata: {
        ...metadata,
        reasonId,
        subjectUi: subject,
      },
    });
    setBusy(false);

    if (error) {
      toast(error, "danger");
      return;
    }
    setDone(true);
    toast("Report submitted — Trust & Safety will review", "success");
  }

  function handleClose() {
    if (busy) return;
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={done ? "Report received" : "Report content"}
      sub={
        done
          ? "Thanks for helping keep Unikbiz safe."
          : `Reporting: ${subject}`
      }
      size="md"
      footer={
        done ? (
          <button type="button" onClick={handleClose} className={btn("primary", "md", "w-full")}>
            Done
          </button>
        ) : (
          <div className="flex w-full gap-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={busy}
              className={btn("outline", "md", "flex-1")}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void submit()}
              disabled={!reasonId || busy || !authUser}
              className={btn("primary", "md", "flex-1 disabled:opacity-40")}
            >
              {busy ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="size-4 animate-spin" /> Sending…
                </span>
              ) : (
                <>
                  <Flag className="size-4" /> Submit report
                </>
              )}
            </button>
          </div>
        )
      }
    >
      {done ? (
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-success/10 text-success">
            <CheckCircle2 className="size-7" />
          </span>
          <div>
            <p className="text-[15px] font-bold">We’ve got your report</p>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-3">
              Our team reviews reports in order. You won’t see updates publicly — action is
              confidential.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {!authUser && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-warning/25 bg-warning/5 px-3.5 py-3 text-[13px] text-ink-2">
              <Sparkles className="mt-0.5 size-4 shrink-0 text-warning" />
              <p>Sign in to submit a report. Fake reports may affect your trust score.</p>
            </div>
          )}

          <div>
            <p className="mb-2 text-xs font-semibold tracking-wide text-ink-3 uppercase">
              Why are you reporting this?
            </p>
            <div className="grid gap-2">
              {REASONS.map((r) => {
                const Icon = r.icon;
                const active = reasonId === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setReasonId(r.id)}
                    className={cn(
                      "flex w-full items-start gap-3 rounded-2xl border px-3 py-3 text-left transition",
                      active
                        ? "border-brand/40 bg-brand/[0.06] shadow-soft"
                        : "border-line hover:border-line-strong hover:bg-card-2/80",
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl",
                        r.tone,
                      )}
                    >
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-bold text-ink">{r.label}</span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-ink-3">
                        {r.hint}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "mt-1 size-4 shrink-0 rounded-full border-2",
                        active ? "border-brand bg-brand ring-2 ring-brand/20" : "border-ink-3/50",
                      )}
                      aria-hidden
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <Field label="More details (optional)" hint="Helps reviewers act faster">
            <textarea
              className="input min-h-[5.5rem] resize-y text-[13px]"
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              placeholder="What happened? Include links or context if useful…"
              maxLength={800}
            />
          </Field>

          <p className="text-[11px] leading-relaxed text-ink-3">
            Reports are confidential. The person you report won’t know who filed it. Abusing the
            report system can reduce your trust score.
          </p>
        </div>
      )}
    </Modal>
  );
}
