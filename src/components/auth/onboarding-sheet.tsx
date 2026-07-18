"use client";

/**
 * In-app personalization sheet.
 *
 * Replaces the old flow where "Personalize" navigated to a separate /onboarding
 * page (which raced the session check and bounced back to /login). Now the same
 * multi-step wizard runs INSIDE the app over Home — open a sheet, finish or
 * skip, and you're still on Home. No navigation, no loop.
 *
 * The Modal is already "centered dialog on desktop, slide-up sheet on mobile"
 * with spring-y enter animations; the wizard supplies its own step transitions
 * (ObStep) and progress (ObProgress).
 */

import { Sparkles } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { SignupCard } from "@/components/auth/signup-card";

export function OnboardingSheet({
  open,
  onClose,
  afterPayment = false,
}: {
  open: boolean;
  onClose: () => void;
  afterPayment?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} size="lg" className="overflow-hidden p-0">
      {/* Gradient banner — sets a "premium moment" tone, animates in with the sheet */}
      <div className="relative shrink-0 overflow-hidden bg-gradient-to-br from-brand via-brand to-brand/70 px-5 pt-5 pb-6 text-white sm:px-7">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-8 -right-6 size-32 rounded-full bg-white/10 blur-2xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-10 left-8 size-24 rounded-full bg-white/10 blur-2xl"
        />
        <div className="relative flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm">
            <Sparkles className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-[0.08em] text-white/80 uppercase">
              {afterPayment ? "You're subscribed" : "Personalize"}
            </p>
            <p className="truncate text-[15px] font-extrabold tracking-tight">
              Tune Unikbiz to your business
            </p>
          </div>
        </div>
      </div>

      {/* The wizard renders chrome-less (embedded) and closes the sheet on finish/skip. */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-7 scrollbar-thin">
        <SignupCard mode="personalize" embedded onDone={onClose} />
      </div>
    </Modal>
  );
}
