"use client";

/**
 * The Unik AI mark.
 *
 * The assistant was wearing the generic four-point sparkle every AI feature
 * shipped since 2023 — it says "there is an AI here" and nothing about which
 * one. This is drawn from the product instead: a **U** aperture that reads as
 * the Unikbiz initial, with a signal arc rising out of it. Business, then
 * intelligence, in that order.
 *
 * `filled` paints it on the brand gradient for headers and avatars; unfilled is
 * the line version for inline use where a solid tile would shout.
 */

import { cn } from "@/lib/utils";

export function UnikAiMark({
  className,
  filled = false,
  title,
}: {
  className?: string;
  filled?: boolean;
  title?: string;
}) {
  const gradientId = filled ? "unik-ai-grad" : undefined;
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      role={title ? "img" : "presentation"}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={cn("size-4", className)}
    >
      {filled ? (
        <defs>
          <linearGradient id={gradientId} x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">
            <stop stopColor="var(--color-ai)" />
            <stop offset="1" stopColor="var(--brand)" />
          </linearGradient>
        </defs>
      ) : null}

      {/* The U — an open aperture rather than a closed letter, so it reads as
          a lens the assistant looks through. */}
      <path
        d="M6.6 4.2v7.1a5.4 5.4 0 0 0 10.8 0V4.2"
        stroke={filled ? `url(#${gradientId})` : "currentColor"}
        strokeWidth={filled ? 2.4 : 1.9}
        strokeLinecap="round"
      />

      {/* Signal arcs — the intelligence, rising out of the aperture. Two, not
          three: the third was decoration. */}
      <path
        d="M9.7 18.6a4.6 4.6 0 0 1 4.6 0"
        stroke={filled ? `url(#${gradientId})` : "currentColor"}
        strokeWidth={filled ? 2.2 : 1.7}
        strokeLinecap="round"
        opacity={0.75}
      />
      <path
        d="M7.5 21a8.4 8.4 0 0 1 9 0"
        stroke={filled ? `url(#${gradientId})` : "currentColor"}
        strokeWidth={filled ? 2.2 : 1.7}
        strokeLinecap="round"
        opacity={0.45}
      />

      {/* One spark, offset — the only ornament, and it earns its place by
          marking where the answer comes from. */}
      <path
        d="M18.4 2.6l.62 1.63 1.63.62-1.63.62-.62 1.63-.62-1.63L16.15 4.85l1.63-.62z"
        fill={filled ? `url(#${gradientId})` : "currentColor"}
      />
    </svg>
  );
}

/** The mark on its brand tile — headers, avatars, empty states. */
export function UnikAiBadge({ className, size = "md" }: { className?: string; size?: "sm" | "md" | "lg" }) {
  const box = size === "sm" ? "size-7" : size === "lg" ? "size-12" : "size-9";
  const glyph = size === "sm" ? "size-4" : size === "lg" ? "size-6" : "size-5";
  return (
    <span
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded-[30%]",
        "bg-gradient-to-br from-ai/18 via-ai/10 to-brand/12 text-ai",
        "ring-1 ring-ai/20",
        box,
        className,
      )}
    >
      <UnikAiMark className={glyph} />
    </span>
  );
}
