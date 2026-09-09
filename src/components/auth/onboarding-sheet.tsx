"use client";

/**
 * In-app personalization sheet.
 *
 * Framer/Figma-style product sheet: sticky brand hero with live progress,
 * direction-aware step motion inside SignupCard, single scroll body.
 * Runs over Home — finish or skip without navigating away.
 */

import { useCallback, useState } from "react";
import { Sparkles, X } from "@/components/ui/icons";
import { Modal } from "@/components/ui/modal";
import { SignupCard } from "@/components/auth/signup-card";
import {
  ObPersonalizeProgress,
  type PersonalizeStepMeta,
} from "@/components/auth/onboarding-ui";
import {
  PERSONALIZE_START_STEP,
  savePersonalizeCursorLocal,
} from "@/lib/onboarding";
import { cn } from "@/lib/utils";

const DEFAULT_META: PersonalizeStepMeta = {
  step: 3,
  localStep: 0,
  localTotal: 12,
  displayStep: 1,
  pct: 0,
  phase: "profile",
  title: "Tune Uniklife to your business",
  sub: "Progress is saved — continue where you left off.",
  eyebrow: "Personalize",
};

export function OnboardingSheet({
  open,
  onClose,
  afterPayment = false,
}: {
  open: boolean;
  onClose: () => void;
  afterPayment?: boolean;
}) {
  const [meta, setMeta] = useState<PersonalizeStepMeta>(DEFAULT_META);

  const handleStepMeta = useCallback((next: PersonalizeStepMeta) => {
    setMeta(next);
  }, []);

  /** Closing (X / overlay) must keep resume cursor — never reset to step 0. */
  const handleClose = useCallback(() => {
    savePersonalizeCursorLocal(PERSONALIZE_START_STEP + meta.localStep);
    onClose();
  }, [meta.localStep, onClose]);

  const eyebrow = afterPayment
    ? "You're subscribed"
    : meta.eyebrow || "Personalize";
  // When resuming mid-flow, always show the current step title (not the intro).
  const heroTitle =
    meta.localStep === 0
      ? afterPayment
        ? "Customize your experience"
        : "Tune Uniklife to your business"
      : meta.title;
  const heroSub =
    meta.localStep === 0
      ? afterPayment
        ? "Set role, goals & interests — feed and AI match your business."
        : "Role, goals, industry & network · about 2 minutes"
      : meta.sub || "Continue where you left off";

  return (
    <Modal
      open={open}
      onClose={handleClose}
      size="lg"
      bare
      hideHandle
      title="Personalize your experience"
      className="min-h-0 overflow-hidden p-0 sm:max-h-[min(92dvh,720px)]"
    >
      <div className="ub-ob-sheet min-h-0 w-full">
        {/* Grab handle (mobile) */}
        <div className="ub-ob-sheet-handle sm:hidden" aria-hidden>
          <span />
        </div>

        {/* Sticky hero + progress */}
        <header className="ub-ob-sheet-hero">
          <span className="ub-ob-sheet-hero-orb ub-ob-sheet-hero-orb--a" aria-hidden />
          <span className="ub-ob-sheet-hero-orb ub-ob-sheet-hero-orb--b" aria-hidden />

          <div className="relative flex items-start gap-3">
            <span className="ub-ob-sheet-badge shrink-0">
              <Sparkles className="size-5" strokeWidth={2} />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <p className="text-[10.5px] font-bold tracking-[0.1em] text-white/75 uppercase">
                {eyebrow}
              </p>
              <div key={meta.localStep} className="ub-ob-sheet-title-swap">
                <p className="mt-0.5 truncate text-[15px] font-extrabold tracking-tight sm:text-[16px]">
                  {heroTitle}
                </p>
                <p className="mt-0.5 line-clamp-1 text-[12px] font-medium text-white/70">
                  {heroSub}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close personalization"
              className="ub-ob-sheet-close shrink-0"
            >
              <X className="size-4" strokeWidth={2.25} />
            </button>
          </div>

          <div className="relative mt-3.5">
            <ObPersonalizeProgress
              localStep={meta.localStep}
              localTotal={meta.localTotal}
              phase={meta.phase}
              compact
              tone="dark"
            />
          </div>
        </header>

        {/* Wizard body — single scroll region */}
        <div className={cn("ub-ob-sheet-body scrollbar-thin")}>
          <SignupCard
            mode="personalize"
            embedded
            onDone={onClose}
            onStepMeta={handleStepMeta}
          />
        </div>
      </div>
    </Modal>
  );
}
