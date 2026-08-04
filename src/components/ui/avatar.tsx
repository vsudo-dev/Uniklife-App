"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const GRADS = [
  "from-sky-500 to-indigo-600",
  "from-orange-500 to-pink-600",
  "from-emerald-500 to-teal-600",
  "from-violet-500 to-fuchsia-600",
  "from-amber-500 to-orange-600",
  "from-cyan-500 to-blue-600",
  "from-rose-500 to-red-600",
];

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function Avatar({
  name,
  src,
  size = 40,
  shape = "circle",
  className,
  ring,
  online,
  seed,
}: {
  name: string;
  /** Optional photo URL — falls back to initials gradient when empty. */
  src?: string | null;
  size?: number;
  shape?: "circle" | "squircle";
  className?: string;
  /** Optional brand/story ring */
  ring?: boolean;
  online?: boolean;
  /**
   * What picks the fallback colour, when the name is not distinctive enough.
   *
   * The gradient is normally hashed from the name, which is right: the same
   * person keeps the same colour everywhere. But threads whose counterparty has
   * no name all render as "Chat", so a list of them became a column of
   * identical discs. Passing a stable per-row id spreads those across the
   * palette without touching anyone whose name is real.
   */
  seed?: string;
}) {
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "?";
  const grad = GRADS[hash(seed || name || "?") % GRADS.length];
  const rawPhoto = typeof src === "string" && src.trim().length > 0 ? src.trim() : null;
  const [photo, setPhoto] = useState<string | null>(rawPhoto);

  useEffect(() => {
    setPhoto(rawPhoto);
  }, [rawPhoto]);

  const face = (
    <span
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden bg-gradient-to-br font-semibold text-white select-none",
        "ring-1 ring-black/5 dark:ring-white/10",
        shape === "circle" ? "rounded-full" : "rounded-[28%]",
        !photo && grad,
        className,
      )}
      aria-hidden
    >
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photo}
          alt=""
          /* The most-instantiated image in the app — 30-60 per feed. Eager,
             undimensioned copies were fetched at full R2 resolution and
             downscaled by CSS to a few dozen pixels, all competing with the
             feed hydration. Lazy + async decode + intrinsic size lets the
             browser skip offscreen rows and reserve layout for the rest. */
          loading="lazy"
          decoding="async"
          width={size}
          height={size}
          className="size-full object-cover"
          onError={() => setPhoto(null)}
        />
      ) : (
        initials
      )}
    </span>
  );

  if (!ring && online === undefined) return face;

  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      {ring ? (
        <span className="rounded-full bg-gradient-to-tr from-market via-events to-ai p-[2px]">
          <span className="block rounded-full bg-bg p-[2px]">{face}</span>
        </span>
      ) : (
        face
      )}
      {online !== undefined && (
        <span
          className={cn(
            "absolute right-0 bottom-0 size-2.5 rounded-full ring-2 ring-card",
            online ? "bg-success" : "bg-ink-3",
          )}
          aria-hidden
        />
      )}
    </span>
  );
}
