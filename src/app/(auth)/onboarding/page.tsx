import { Suspense } from "react";
import type { Metadata } from "next";
import { OnboardingResume } from "@/components/auth/onboarding-resume";

export const metadata: Metadata = {
  title: "Business personalization",
  description: "Personalize Uniklife for your business role, goals and industry.",
};

export default function OnboardingPage() {
  /* OnboardingResume reads useSearchParams() — Suspense is required for the
     static prerender to bail out cleanly (same pattern as login/signup). */
  return (
    <Suspense
      fallback={
        <div className="grid min-h-[40dvh] place-items-center text-sm text-ink-3">Loading…</div>
      }
    >
      <OnboardingResume />
    </Suspense>
  );
}
