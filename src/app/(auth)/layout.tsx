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
  · Desktop: brand experience left · form column right (product density)
  · Phone / PWA: full-height app frame — compact hero, sheet-style form,
    safe-area padding, sticky primary actions (see .ub-auth-mobile / globals)
*/
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="ub-auth-root relative flex min-h-dvh flex-col bg-bg lg:flex-row lg:overflow-hidden">
      <StoreHydrator />
      <AuthBackdrop />
      <ExperiencePanel />

      {/* Desktop: no hard seam — the column's own background is a horizontal
          fade (see .ub-auth-main), so left panel and form melt together. */}
      <main className="ub-auth-main relative z-10 flex flex-1 flex-col overflow-y-auto safe-pt safe-pb lg:basis-[42%] lg:items-center lg:justify-center lg:px-10 xl:basis-[38%] xl:px-12">
        {/* Phone wash — soft gradient over map, never competes with form */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-bg/15 via-bg/78 to-bg lg:hidden"
        />
        <MobileMapWatermark />

        <div className="ub-auth-stage relative flex w-full flex-1 flex-col px-4 pt-2.5 pb-3 sm:px-6 sm:pt-4 sm:pb-5 lg:my-auto lg:max-w-[420px] lg:flex-none lg:px-0 lg:py-10 xl:max-w-[440px]">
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
  );
}
