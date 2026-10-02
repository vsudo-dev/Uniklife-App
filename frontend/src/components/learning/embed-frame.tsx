"use client";

import { ExternalLink } from "@/components/ui/icons";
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
  return (
    <div className={cn("w-full", className)}>
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black">
        <iframe
          key={embed.src}
          src={embed.src}
          title={title || "Lesson video"}
          className="absolute inset-0 size-full border-0"
          allow="autoplay; fullscreen; picture-in-picture; encrypted-media; clipboard-write"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          loading="lazy"
        />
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
