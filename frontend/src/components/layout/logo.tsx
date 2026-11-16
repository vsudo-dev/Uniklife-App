"use client";

import { cn } from "@/lib/utils";
import { useBrandLogo } from "@/lib/branding";

/** Shipped with the app, and used until (or unless) the admin sets another. */
export const DEFAULT_LOGO = "/brand/uniklife-mark-transparent.png";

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
 * Wordmark.
 *
 * It used to carry a PRO / MAX pill after the name. That went with the
 * subscription model — the badge branded something this product does not sell.
 */
export function Wordmark({
  className,
  /** Retained for call-site compatibility; tier badges are no longer part of the brand. */
  showTier = false,
  accentClassName = "text-brand",
}: {
  className?: string;
  /** @deprecated The wordmark no longer displays account tiers. */
  showTier?: boolean;
  /** @deprecated The redesigned wordmark is deliberately one colour. */
  accentClassName?: string;
}) {
  void showTier;
  void accentClassName;
  return (
    <span className={cn("inline-flex h-8 items-center justify-center", className)} aria-label="Uniklife">
      {/* Both lockups use the same gold/navy emblem. Only the one-colour wordmark
          changes so it stays crisp on the active surface. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/uniklife-wordmark-light.png"
        alt=""
        width={146}
        height={32}
        className="h-8 w-auto dark:hidden"
        aria-hidden
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/uniklife-wordmark-dark.png"
        alt=""
        width={146}
        height={32}
        className="hidden h-8 w-auto dark:block"
        aria-hidden
      />
    </span>
  );
}
