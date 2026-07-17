import { Suspense } from "react";
import type { Metadata } from "next";
import { SignupCard } from "@/components/auth/signup-card";

export const metadata: Metadata = { title: "Create account · Unikbiz" };

export default function SignupPage() {
  return (
    <Suspense
      fallback={
        <div className="grid min-h-[40dvh place-items-center text-sm text-ink-3">Loading…</div>
      }
    >
      <SignupCard />
    </Suspense>
  );
}
