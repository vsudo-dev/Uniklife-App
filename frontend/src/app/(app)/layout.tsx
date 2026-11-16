import { Suspense } from "react";
import { AuthGate } from "@/components/layout/auth-gate";
import { AppShell } from "@/components/layout/app-shell";
import { NavProvider } from "@/components/layout/nav-progress";
import { DeviceLimitGate } from "@/components/layout/device-limit-gate";
import { FirstPasswordGate } from "@/components/layout/first-password-gate";

/* Full app chrome OR public share shell (post links) — decided in AppShell. */
export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="grid min-h-dvh place-items-center bg-bg text-sm text-ink-3">Loading…</div>
      }
    >
      <AuthGate>
        <DeviceLimitGate>
          <FirstPasswordGate>
            <NavProvider>
              <AppShell>{children}</AppShell>
            </NavProvider>
          </FirstPasswordGate>
        </DeviceLimitGate>
      </AuthGate>
    </Suspense>
  );
}
