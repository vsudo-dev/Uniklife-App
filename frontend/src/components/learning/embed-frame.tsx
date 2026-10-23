"use client";

import { useEffect, useState } from "react";
import { ExternalLink, RefreshCw } from "@/components/ui/icons";
import type { Embed } from "@/lib/video-embed";
import { cn } from "@/lib/utils";

/* Plays a lesson from a service that only offers a player page — Google Drive,
   Loom, Wistia, Dailymotion, Streamable, Facebook, Bunny, Cloudflare Stream,
   Vidyard. The service draws its own controls, so there is no custom chrome, no
   watch-progress and no "ended" event (a cross-origin frame does not report them);
   the learner marks the lesson complete as with any other embed.

   The frame's host must be in the site's CSP frame-src (FRAME_HOSTS in
   src/lib/video-embed.ts) — otherwise the browser shows "This content is blocked". */
export function EmbedFrame({
  embed,
  originalUrl,
  title,
  className,
  compact,
}: {
  embed: Embed;
  /** The link the admin pasted, offered as an "open in a new tab" fallback. */
  originalUrl?: string;
  title?: string;
  className?: string;
  compact?: boolean;
}) {
  /* A cross-origin frame cannot tell us it failed, but it does fire `load` once the player page is up.
     No load within 8s (Drive throttling a busy file, a stalled network) → a visible retry instead of an
     endless blank frame. A Drive error page that DOES load (quota notice) is drawn by Google itself. */
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setLoaded(false);
    setBusy(false);
    const t = setTimeout(() => setBusy(true), 8000);
    return () => clearTimeout(t);
  }, [embed.src, attempt]);

  return (
    <div className={cn("w-full", className)}>
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black">
        <iframe
          key={`${embed.src}#${attempt}`}
          onLoad={() => setLoaded(true)}
          src={embed.src}
          title={title || "Lesson video"}
          className="absolute inset-0 size-full border-0"
          allow="autoplay; fullscreen; picture-in-picture; encrypted-media; clipboard-write"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          loading="lazy"
        />
        {busy && !loaded ? (
          <div className="absolute inset-0 grid place-items-center bg-black/80 p-4 text-center text-white" role="status">
            <div>
              <p className="text-sm font-bold">Video is busy</p>
              <p className="mt-1 text-xs text-white/70">It is taking longer than usual to start.</p>
              <button type="button" onClick={() => setAttempt((a) => a + 1)} className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-xs font-bold text-black">
                <RefreshCw className="size-3.5" /> Retry
              </button>
            </div>
          </div>
        ) : null}
      </div>
      {!compact && (embed.hint || originalUrl) ? (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[11.5px] text-ink-3">
          {embed.hint ? <span>{embed.hint}</span> : null}
          {originalUrl ? (
            <a
              href={originalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"
            >
              <ExternalLink className="size-3" /> Open in a new tab
            </a>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
