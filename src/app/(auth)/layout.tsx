import { LearningLoginShell } from "@/components/auth/learning-login-shell";
import { AuthBackdrop } from "@/components/auth/backdrop";
import {
  ExperiencePanel,
  MobileAuthHero,
  MobileMapWatermark,
} from "@/components/auth/experience-panel";
import { AuthFooter } from "@/components/auth/auth-card";
import { StoreHydrator } from "@/components/layout/store-hydrator";
import { ConfirmHost } from "@/components/ui/confirm-dialog";
import { Toaster } from "@/components/ui/toaster";
import { AuthSplash } from "@/components/auth/auth-splash";

/*
  Auth shell — premium continuous canvas (layout unchanged).
  · Desktop: map + form dissolve via ~170px atmospheric seam
  · Phone: frosted sheet over soft map wash
*/
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <LearningLoginShell loginContent={children}>
    <div className="ub-auth-root relative flex min-h-dvh flex-col lg:flex-row lg:overflow-hidden">
      <AuthSplash />
      <StoreHydrator />
      <AuthBackdrop />
      <ExperiencePanel />

      {/* 160–180px atmospheric bridge — layered radials + soft fog */}
      <div className="ub-auth-seam" aria-hidden />

      <main className="ub-auth-main relative z-10 flex flex-1 flex-col overflow-y-auto safe-pt safe-pb lg:basis-[42%] lg:items-center lg:justify-center lg:px-10 xl:basis-[38%] xl:px-12">
        {/* Translucent frosted surface (desktop) */}
        <div className="ub-auth-main-wash" aria-hidden />

        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#FCFCFD]/40 via-[#FCFCFD]/85 to-white lg:hidden dark:from-bg/20 dark:via-bg/80 dark:to-bg"
        />
        <MobileMapWatermark />

        <div className="ub-auth-stage relative z-[1] flex w-full flex-1 flex-col px-4 pt-2.5 pb-3 sm:px-6 sm:pt-4 sm:pb-5 lg:my-auto lg:max-w-[420px] lg:flex-none lg:px-0 lg:py-10 xl:max-w-[440px]">
          <MobileAuthHero />
          <div className="ub-auth-form-slot relative w-full lg:flex-none">
            {children}
          </div>
          <AuthFooter />
        </div>
      </main>

      <Toaster />
      <ConfirmHost />
    </div>
    </LearningLoginShell>
  );
}
