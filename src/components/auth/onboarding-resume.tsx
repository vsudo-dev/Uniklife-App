"use client";

/**
 * Resume / post-payment personalization for signed-in members.
 * Skips account creation — starts at role step (mode=personalize).
 */

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { SignupCard } from "@/components/auth/signup-card";
import {
  isOnboardingDoneLocal,
  isOnboardingSkippedLocal,
  needsPersonalization,
} from "@/lib/onboarding";
import { supabase } from "@/lib/supabase/client";
import { useStore } from "@/lib/store";

export function OnboardingResume() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const authUser = useStore((s) => s.authUser);
  const [ready, setReady] = useState(false);
  const afterPayment = searchParams.get("after_payment") === "1";
  const force = searchParams.get("force") === "1";

  useEffect(() => {
    let active = true;
    void (async () => {
      if (!supabase) {
        if (active) setReady(true);
        return;
      }

      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        router.replace(afterPayment ? "/login?next=/onboarding?after_payment=1" : "/signup");
        return;
      }

      const uid = data.session.user.id;
      const need = await needsPersonalization(uid);

      // Fully done and not forcing resume → home
      if (!force && !afterPayment && !need && isOnboardingDoneLocal() && !isOnboardingSkippedLocal()) {
        router.replace("/home");
        return;
      }

      // Cloud already completed and not after-payment force
      if (!force && !afterPayment && !need) {
        const { data: prof } = await supabase
          .from("profiles")
          .select("onboarding_completed_at")
          .eq("id", uid)
          .maybeSingle();
        if (prof && (prof as { onboarding_completed_at?: string }).onboarding_completed_at) {
          router.replace("/home");
          return;
        }
      }

      void authUser;
      if (active) setReady(true);
    })();
    return () => {
      active = false;
    };
  }, [router, authUser, afterPayment, force]);

  if (!ready) {
    return (
      <div className="flex min-h-[40dvh] flex-col items-center justify-center gap-2 text-ink-3">
        <Loader2 className="size-6 animate-spin text-brand" />
        <p className="text-sm">
          {afterPayment ? "Preparing your experience…" : "Preparing personalization…"}
        </p>
      </div>
    );
  }

  return <SignupCard mode="personalize" />;
}
