"use client";

/**
 * "Complete your business profile" — the moment someone tries to post.
 *
 * Design brief for an interruption: it has to be worth the interruption. A
 * dialog that says "profile incomplete" and offers a link is a nag. This one
 * names every missing field, shows how far along they are, and hands them the
 * exact form — so the interruption is the shortest path to being finished.
 *
 * Tone matters too. Nobody is being told off: they are three fields away from
 * a page buyers can act on, and the copy says that.
 */

import { useEffect } from "react";
import { ArrowRight, Check, X } from "@/components/ui/icons";
import { Modal } from "@/components/ui/modal";
import { btn } from "@/components/ui/button";
import { GATE_LABELS, gateFixHref, type GateField } from "@/lib/post-gate";
import {
  closeProfileGate,
  dismissProfileGate,
  refreshPostGate,
  useStore,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { FastLink } from "@/components/layout/nav-progress";

/** Order the fields the way the form does, so the list reads as a path. */
const ORDER: GateField[] = ["business", "name", "category", "location", "about", "logo"];

export function CompleteProfileDialog() {
  const open = useStore((s) => s.profileGateOpen);
  const gate = useStore((s) => s.postGate);

  /* Re-check on open: they may have filled it in on another tab, and being
     told to complete a profile that is already complete is worse than the
     original block. */
  useEffect(() => {
    if (open) void refreshPostGate();
  }, [open]);

  const missing = ORDER.filter((f) => gate.missing.includes(f));
  const done = Math.max(0, gate.total - missing.length);
  const pct = gate.total ? Math.round((done / gate.total) * 100) : 0;

  return (
    <Modal
      open={open}
      onClose={dismissProfileGate}
      title="Complete your business profile"
      sub={
        gate.hasBusiness
          ? "Posts are published as your business, so buyers need to know who you are."
          : "Posts are published as a business — create yours and you're ready to post."
      }
      size="sm"
    >
      {gate.hasBusiness && gate.total > 0 ? (
        <div className="mb-4">
          <div className="mb-1.5 flex items-baseline justify-between">
            <span className="text-[12px] font-semibold text-ink-2">
              {gate.businessName || "Your business"}
            </span>
            <span className="text-[11px] font-bold tabular-nums text-ink-3">
              {done}/{gate.total} done
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-card-2">
            <div
              className="h-full rounded-full bg-gradient-to-r from-brand to-ai transition-[width] duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      ) : null}

      <ul className="space-y-1.5">
        {ORDER.filter((f) => gate.hasBusiness || f === "business").map((f) => {
          const isMissing = missing.includes(f);
          // Fields that are already done are worth showing: progress is the
          // reason someone finishes rather than closes the dialog.
          if (!isMissing && !gate.hasBusiness) return null;
          if (!isMissing && !gate.missing.length) return null;
          const meta = GATE_LABELS[f];
          return (
            <li
              key={f}
              className={cn(
                "flex items-start gap-2.5 rounded-xl border p-2.5",
                isMissing ? "border-line bg-card" : "border-transparent bg-card-2/50",
              )}
            >
              <span
                className={cn(
                  "mt-px flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-black",
                  isMissing ? "bg-market/12 text-market" : "bg-success/12 text-success",
                )}
              >
                {isMissing ? "!" : <Check className="size-3" strokeWidth={3} />}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    "block text-[13px] font-bold",
                    isMissing ? "text-ink" : "text-ink-3 line-through",
                  )}
                >
                  {meta.label}
                </span>
                {isMissing ? (
                  <span className="block text-[11.5px] leading-relaxed text-ink-3">
                    {meta.help}
                  </span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 flex gap-2">
        {/* Abandoning forgets whatever was being created. "Complete profile"
            below does not, because they are on their way to finishing it. */}
        <button
          type="button"
          onClick={dismissProfileGate}
          className={cn(btn("soft", "md"), "flex-1")}
        >
          <X className="size-4" /> Not now
        </button>
        <FastLink
          href={gateFixHref(gate)}
          onClick={closeProfileGate}
          className={cn(btn("primary", "md"), "flex-[1.4]")}
        >
          {gate.hasBusiness ? "Complete profile" : "Create business"}
          <ArrowRight className="size-4" />
        </FastLink>
      </div>

      <p className="mt-2.5 text-center text-[11px] leading-relaxed text-ink-3">
        Takes a minute. Once it's done you can post, list products and raise requirements.
      </p>
    </Modal>
  );
}
