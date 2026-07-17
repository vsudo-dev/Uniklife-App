import { Suspense } from "react";
import type { Metadata } from "next";
import { LoginCard } from "@/components/auth/login-card";

export const metadata: Metadata = { title: "Sign in · Unikbiz" };

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="grid min-h-[40dvh] place-items-center text-sm text-ink-3">Loading…</div>
      }
    >
      <LoginCard />
    </Suspense>
  );
}
