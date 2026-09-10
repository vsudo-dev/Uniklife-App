"use client";

import { cn } from "@/lib/utils";
import { useBrandLogo } from "@/lib/branding";

/** Shipped with the app, and used until (or unless) the admin sets another. */
export const DEFAULT_LOGO = "/brand/uniklife-mark.png";

/**
 * The brand mark.
 *
 * The source comes from `system_settings.branding.logoUrl` when one is set, so
 * the logo can be replaced from the admin console without a deploy. The bundled
 * file is the fallback and renders immediately — a logo that shows nothing while
 * a fetch is in flight is worse than one that never changes.
 *
 * The mark already carries its own dark ground and ring, so it is not tinted,
 * gradient-backed or given a border here. Putting a brand mark inside a coloured
 * chip is how you end up with two competing shapes.
 */
export function Logo({ size = 32, className }: { size?: number; className?: string }) {
  const src = useBrandLogo();
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={cn("shrink-0 rounded-[11px] object-cover", className)}
      aria-hidden
    />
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
  const a = from || "#3159C8";
  const b = to || "#6557C5";
  return (
    <span
      style={{ backgroundImage: `linear-gradient(120deg, ${a}, ${b})` }}
      className={cn(
        "inline-flex shrink-0 items-center rounded-[6px] font-extrabold text-white uppercase",
        "leading-none tracking-[0.06em]",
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
  /** No longer draws anything — see the note where the badge used to render. */
  showTier = false,
  accentClassName = "text-brand",
}: {
  className?: string;
  /** Off for public/marketing chrome, where there is no signed-in user to badge. */
  showTier?: boolean;
  /**
   * The colour of "life".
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
          Unik<span className={accentClassName}>life</span>
        </span>
        {/* Rendered through a child, not a `showTier &&` on a hook result: a
            hook cannot be called conditionally, so the wordmark used to issue
            the my_plan RPC even on public marketing chrome where there is no
            session — two 401s in the console on the homepage, for a badge that
            was never going to be drawn. */}
        {/* No tier badge on the wordmark. It read "MAX" beside the logo —
            branding for a subscription this product does not sell, since plans
            are granted per account rather than bought. TierBadge is still
            exported for the admin editor, which previews the tag being
            configured. */}
      </span>
    </span>
  );
}

