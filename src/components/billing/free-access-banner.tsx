"use client";

/**
 * "You have free Max until 14 Aug."
 *
 * A platform-wide giveaway that nobody notices is a cost with no return, so the
 * campaign gets one small strip under the top bar. Two decisions worth keeping:
 *
 *  · It renders off `access.source === "promo"`, not off the campaign setting.
 *    Someone already paying for Max during a Max giveaway is not receiving
 *    anything, and telling them they are is a lie they can check. The server
 *    decides who the promo actually applies to; this only reports it.
 *  · Dismissal is per campaign, keyed on plan + end date. Dismissing it should
 *    mean "I've read this one", not "never tell me about a giveaway again".
 *
 * Not sticky, deliberately — it scrolls away like an announcement rather than
 * competing with the top bar for the same 40 pixels on every screen.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { Sparkles, X } from "lucide-react";
import { useEntitlements } from "@/lib/entitlements";
import { freeAccessEndsLabel, freeAccessPlanLabel, useFreeAccess } from "@/lib/free-access";
import { cn } from "@/lib/utils";

const DISMISS_KEY = "ub.free-access.dismissed";

export function FreeAccessBanner() {
  const { config, live } = useFreeAccess();
  const { access, loading } = useEntitlements();
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  // Read once on mount: touching localStorage during render would differ
  // between the server pass and the client one.
  useEffect(() => {
    try {
      setDismissed(window.localStorage.getItem(DISMISS_KEY));
    } catch {
      /* private mode — just show it */
    }
    setReady(true);
  }, []);

  const granted = access.source === "promo";
  const campaign = `${config.planKey}:${config.expiresAt ?? "open"}`;

  if (!ready || loading || !live || !granted || dismissed === campaign) return null;

  const plan = freeAccessPlanLabel(config.planKey);
  const ends = freeAccessEndsLabel(config.expiresAt);

  function dismiss() {
    setDismissed(campaign);
    try {
      window.localStorage.setItem(DISMISS_KEY, campaign);
    } catch {
      /* nothing to do — it stays hidden for this session either way */
    }
  }

  return (
    <div
      className={cn(
        "flex items-center gap-2 border-b border-brand/20 bg-brand/5 px-4 py-1.5",
        "text-[12px] font-semibold text-brand",
      )}
    >
      <Sparkles className="size-3.5 shrink-0" />
      <Link href="/pricing" className="min-w-0 flex-1 truncate hover:underline">
        {config.note ? `${config.note} — ` : ""}
        {plan} is free for everyone{ends ? ` until ${ends}` : ""}.{" "}
        <span className="font-medium text-ink-3">See what&apos;s included</span>
      </Link>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss"
        className="-my-2 grid size-9 shrink-0 place-items-center rounded-lg text-ink-3 transition hover:bg-brand/10 hover:text-brand"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}
