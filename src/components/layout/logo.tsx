"use client";

import { cn } from "@/lib/utils";
import { useMyTier } from "@/lib/tier-tag";

export function Logo({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span
      style={{ width: size, height: size }}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-[11px]",
        "bg-gradient-to-br from-brand via-brand to-ai text-white shadow-soft",
        "ring-1 ring-white/10",
        className,
      )}
      aria-hidden
    >
      <svg
        viewBox="0 0 24 24"
        width={Math.round(size * 0.55)}
        height={Math.round(size * 0.55)}
        fill="none"
        stroke="currentColor"
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M6 4v9a6 6 0 0 0 12 0V4" />
      </svg>
    </span>
  );
}

/**
 * Subscriber tier badge — the PRO / MAX lockup that sits after the wordmark.
 *
 * Modelled on Amazon Prime and Flipkart Plus: a small, high-contrast pill locked to
 * the brand rather than a separate logo. Deliberately a pill and not coloured text,
 * because the wordmark already carries a brand colour and two coloured words beside
 * each other read as one wordmark rather than a brand plus a status.
 *
 * Colours come from the plan row, not from a hardcoded key map, so the admin can
 * rename a tier or recolour its badge without a deploy. The inline gradient is
 * therefore unavoidable — the values are data, so they cannot be Tailwind classes.
 */
export function TierBadge({
  tag,
  from,
  to,
  size = "md",
  className,
}: {
  tag: string | null | undefined;
  from?: string | null;
  to?: string | null;
  size?: "sm" | "md";
  className?: string;
}) {
  if (!tag) return null;
  // Falls back to the brand blue→violet pair when a plan has a tag but no colours,
  // so a half-configured plan still renders a legible badge.
  const a = from || "#2563EB";
  const b = to || "#7C3AED";
  return (
    <span
      style={{ backgroundImage: `linear-gradient(135deg, ${a}, ${b})` }}
      className={cn(
        "inline-flex shrink-0 items-center rounded-[6px] font-extrabold text-white uppercase",
        "leading-none tracking-[0.06em] shadow-sm",
        size === "sm" ? "px-1.5 py-[3px] text-[9px]" : "px-2 py-[4px] text-[10px]",
        className,
      )}
      // Not aria-hidden: for a paying user this is meaningful status, not decoration.
      aria-label={`${tag} subscriber`}
    >
      {tag}
    </span>
  );
}

/**
 * Wordmark, with the subscriber badge when the signed-in user has one.
 *
 * The badge is fetched rather than passed in because the wordmark is rendered from
 * several shells (sidebar, admin, auth, public share) and threading a plan prop
 * through all of them would mean the badge silently missing wherever someone forgot.
 */
export function Wordmark({
  className,
  showTier = true,
  accentClassName = "text-brand",
}: {
  className?: string;
  /** Off for public/marketing chrome, where there is no signed-in user to badge. */
  showTier?: boolean;
  /**
   * The colour of "biz".
   *
   * `text-brand` is blue #1d4ed8, chosen to sit on the app's near-white shell.
   * On the landing hero the wordmark sits on a dark photograph, where that same
   * blue measures ~2.2:1 — the brand half of the brand name was the lowest
   * contrast text on the page. Callers on dark chrome pass the lifted tone the
   * hero already uses for its accent instead of the shell one.
   */
  accentClassName?: string;
}) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <Logo />
      <span className="flex items-center gap-1.5">
        <span className="text-[17px] font-extrabold tracking-tight">
          Unik<span className={accentClassName}>biz</span>
        </span>
        {/* Rendered through a child, not a `showTier &&` on a hook result: a
            hook cannot be called conditionally, so the wordmark used to issue
            the my_plan RPC even on public marketing chrome where there is no
            session — two 401s in the console on the homepage, for a badge that
            was never going to be drawn. */}
        {showTier ? <WordmarkTier /> : null}
      </span>
    </span>
  );
}

function WordmarkTier() {
  const tier = useMyTier();
  if (!tier?.tag) return null;
  return <TierBadge tag={tier.tag} from={tier.from} to={tier.to} />;
}
