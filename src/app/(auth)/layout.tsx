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

/*
  Auth shell
  · Desktop: brand experience left · form column right
  · Phone / PWA: full-height app frame — compact hero, sheet-style form,
    safe-area padding, sticky primary actions (see .ub-auth-mobile)
*/
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="ub-auth-root relative flex min-h-dvh flex-col bg-bg lg:flex-row lg:overflow-hidden">
      <StoreHydrator />
      <AuthBackdrop />
      <ExperiencePanel />

      <main className="ub-auth-main relative z-10 flex flex-1 flex-col overflow-y-auto safe-pt safe-pb lg:basis-[42%] lg:items-center lg:justify-center lg:border-l lg:border-line lg:bg-card lg:px-10 lg:shadow-[-16px_0_48px_-24px_rgba(15,23,42,0.22)] xl:basis-[38%]">
        {/* Phone wash — soft gradient over map, never competes with form */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-bg/20 via-bg/75 to-bg lg:hidden"
        />
        <MobileMapWatermark />

        <div className="ub-auth-stage relative flex w-full flex-1 flex-col px-4 pt-3 pb-4 sm:px-6 sm:pt-5 sm:pb-6 lg:my-auto lg:max-w-[440px] lg:flex-none lg:px-0 lg:py-8">
          <MobileAuthHero />
          <div className="ub-auth-form-slot relative flex min-h-0 flex-1 flex-col lg:flex-none">
            {children}
          </div>
          <AuthFooter />
        </div>
      </main>

      <Toaster />
      <ConfirmHost />
    </div>
  );
}
