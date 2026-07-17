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
  Auth shell — continuous cinematic backdrop.
  Desktop: left brand + India network, right form.
  Mobile / tablet: map watermark + compact hero, scrollable form.
*/
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col bg-bg lg:flex-row lg:overflow-hidden">
      <StoreHydrator />
      <AuthBackdrop />
      <ExperiencePanel />

      <main className="relative z-10 flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-5 safe-pt safe-pb sm:px-6 sm:py-8 lg:basis-[42%] lg:border-l lg:border-line lg:bg-card lg:px-10 lg:shadow-[-16px_0_48px_-24px_rgba(15,23,42,0.22)] xl:basis-[38%]">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-bg/30 via-bg/70 to-bg lg:hidden"
        />
        <MobileMapWatermark />

        <div className="relative my-auto w-full max-w-[400px] sm:max-w-[420px] lg:max-w-[440px]">
          <MobileAuthHero />
          {children}
          <AuthFooter />
        </div>
      </main>

      <Toaster />
      <ConfirmHost />
    </div>
  );
}
