"use client";

/**
 * /onboarding is now a thin redirect into the in-app personalization sheet on
 * Home. Personalization used to live on this standalone page, but navigating
 * here raced the session check and could bounce signed-in users back to /login.
 * Home hosts the same wizard in a sheet (see OnboardingSheet) — so we just send
 * people there with the right intent and let the app open it in place.
 */

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "@/components/ui/icons";
import { supabase } from "@/lib/supabase/client";

export function OnboardingResume() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const afterPayment = searchParams.get("after_payment") === "1";
  const target = afterPayment ? "/home?welcome_paid=1" : "/home?personalize=1";

  useEffect(() => {
    let active = true;
    void (async () => {
      if (!supabase) {
        router.replace(target);
        return;
      }
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      // Signed in → open the sheet on Home. Not signed in → sign in, then return
      // to Home with the same intent (never loops back to this page).
      router.replace(
        data.session ? target : `/login?next=${encodeURIComponent(target)}`,
      );
    })();
    return () => {
      active = false;
    };
  }, [router, target]);

  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-2 text-ink-3">
      <Loader2 className="size-6 animate-spin text-brand" />
      <p className="text-sm">Opening personalization…</p>
    </div>
  );
}
