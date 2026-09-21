import { AuthFooter } from "@/components/auth/auth-card";
import { AuthMark } from "@/components/auth/auth-mark";
import { StoreHydrator } from "@/components/layout/store-hydrator";
import { ConfirmHost } from "@/components/ui/confirm-dialog";
import { Toaster } from "@/components/ui/toaster";

/*
  Auth shell — one surround for every auth route.

  THERE USED TO BE TWO, AND NEITHER WAS SHARED

  `LearningLoginShell` opened with `if (pathname !== "/login") return children`,
  so /login rendered its own "story panel" — a photo collage, a four-scene
  grid and its own stylesheet — and never saw this layout at all. Everything
  else (/signup, /forgot, /otp) got a different one: a map backdrop, an
  "experience panel" beside the form, a mobile map watermark and a ~170px
  atmospheric seam blending the two halves. Sign-in and sign-up were therefore
  two unrelated designs of different vintages, which is exactly how they read.

  Now there is one: a single centred column on a quiet brand-tinted surface.
  No map, no seam, no collage, no split. The form is the only thing on the
  page, which is what somebody arriving at a sign-in screen is there for, and
  it means /login and /signup are finally the same product.

  The background is two soft radials plus a fine grid, all built from theme
  tokens so dark mode follows automatically rather than needing a second set of
  images. It is drawn with `pointer-events-none` under `z-0`, so nothing in it
  can ever intercept a tap meant for the form.
*/
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-x-hidden bg-bg">
      <StoreHydrator />

      {/* Decorative only — never in the way of the form. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <div className="absolute -top-[18rem] left-1/2 size-[42rem] -translate-x-1/2 rounded-full bg-brand/[0.13] blur-[120px]" />
        <div className="absolute -bottom-[22rem] -right-[10rem] size-[38rem] rounded-full bg-ai/[0.10] blur-[120px]" />
        <div
          className="absolute inset-0 opacity-[0.035] dark:opacity-[0.05]"
          style={{
            backgroundImage:
              "linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)",
            backgroundSize: "56px 56px",
            maskImage: "radial-gradient(ellipse 80% 60% at 50% 40%, black, transparent 75%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 80% 60% at 50% 40%, black, transparent 75%)",
          }}
        />
      </div>

      <main className="safe-pt safe-pb relative z-10 flex flex-1 flex-col items-center justify-center px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex w-full max-w-[26rem] flex-col">
          <AuthMark />
          {children}
          <AuthFooter />
        </div>
      </main>

      <Toaster />
      <ConfirmHost />
    </div>
  );
}
