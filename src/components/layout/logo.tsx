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
 * Wordmark.
 *
 * It used to carry a PRO / MAX pill after the name. That went with the
 * subscription model — the badge branded something this product does not sell.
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
      </span>
    </span>
  );
}

