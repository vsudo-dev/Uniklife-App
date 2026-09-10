"use client";

/**
 * "You have free Max until 14 Aug."
 *
 * A platform-wide giveaway that nobody notices is a cost with no return, so the
 * campaign gets one small strip under the top bar. It renders off
 * `access.source === "promo"`, not off the campaign setting: someone already
 * paying for Max during a Max giveaway is not receiving anything, and telling
 * them they are is a lie they can check. The server decides who the promo
 * actually applies to; this only reports it.
 *
 * DISMISSAL IS PERMANENT AND ACCOUNT-WIDE — the owner's explicit contract.
 * This used to be a localStorage key scoped to the campaign, which broke the
 * promise twice over: dismissing on a phone did nothing for the same member's
 * laptop, and a new campaign (or just an extended end date) resurrected a
 * banner they had already waved away. The flag now lives on the account
 * (`user_flags`), so one X, anywhere, ends it everywhere, for good.
 *
 * Not sticky, deliberately — it scrolls away like an announcement rather than
 * competing with the top bar for the same 40 pixels on every screen.
 */

import { useEffect, useState } from "react";
import { Sparkles, X } from "@/components/ui/icons";
import { useEntitlements } from "@/lib/entitlements";
import { freeAccessEndsLabel, freeAccessPlanLabel, useFreeAccess } from "@/lib/free-access";
import { hasUserFlag, setUserFlag } from "@/lib/user-flags";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const DISMISS_FLAG = "free_access_banner_dismissed";
/** The old per-campaign key. Anyone who ever dismissed under the old rules
    already said "enough" — honour it as the permanent flag. */
const LEGACY_KEY = "ub.free-access.dismissed";

export function FreeAccessBanner() {
  const { config, live } = useFreeAccess();
  const { access, loading } = useEntitlements();
  // Keyed on the resolved user, not `[]`. The account flag is only readable
  // once the session exists; running the check once at mount meant a cold load
  // where auth had not restored yet queried with no session, got "not
  // dismissed", and never re-checked — so a device the account had already
  // dismissed on kept showing the banner. Re-running when the id lands closes
  // that, exactly as the mobile banner does.
  const uid = useStore((s) => s.authUser?.id ?? null);
  const [dismissed, setDismissed] = useState(true); // hidden until proven wanted

  useEffect(() => {
    if (!uid) return;
    let alive = true;
    void (async () => {
      try {
        if (window.localStorage.getItem(LEGACY_KEY)) {
          // Migrate the old device-level dismissal up to the account, once.
          window.localStorage.removeItem(LEGACY_KEY);
          await setUserFlag(DISMISS_FLAG);
          return; // stays hidden
        }
      } catch {
        /* private mode — fall through to the server answer */
      }
      const has = await hasUserFlag(DISMISS_FLAG);
      if (alive) setDismissed(has);
    })();
    return () => {
      alive = false;
    };
  }, [uid]);

  const granted = access.source === "promo";
  if (loading || !live || !granted || dismissed) return null;

  const plan = freeAccessPlanLabel(config.planKey);
  const ends = freeAccessEndsLabel(config.expiresAt);

  function dismiss() {
    setDismissed(true);
    void setUserFlag(DISMISS_FLAG);
  }

  return (
    <div
      className={cn(
        "flex items-center gap-2 border-b border-brand/20 bg-brand/5 px-4 py-1.5",
        "text-[12px] font-semibold text-brand",
      )}
    >
      <Sparkles className="size-3.5 shrink-0" />
      {/* No longer a link. "See what's included" pointed at a plan comparison
          that no longer exists, and the sentence beside it already says the
          thing worth knowing. */}
      <span className="min-w-0 flex-1 truncate">
        {config.note ? `${config.note} — ` : ""}
        {plan} is free for everyone{ends ? ` until ${ends}` : ""}.
      </span>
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
