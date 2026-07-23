"use client";

/**
 * Rich link embed for post bodies — YouTube facade (thumbnail → iframe) and a
 * favicon link card for everything else. Renders nothing without a URL.
 */
import { useMemo, useState } from "react";
import { ExternalLink, Play } from "lucide-react";
import { detectEmbed } from "@/lib/link-embed";

export function LinkEmbed({ text }: { text?: string }) {
  const embed = useMemo(() => detectEmbed(text || ""), [text]);
  const [play, setPlay] = useState(false);

  if (!embed) return null;

  if (embed.kind === "youtube") {
    return (
      <div className="mt-3 overflow-hidden rounded-2xl border border-line bg-black">
        <div className="relative aspect-video w-full">
          {play ? (
            <iframe
              src={`https://www.youtube.com/embed/${embed.id}?autoplay=1&rel=0&modestbranding=1`}
              title="YouTube video"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              className="absolute inset-0 size-full"
            />
          ) : (
            <button
              type="button"
              onClick={() => setPlay(true)}
              className="group absolute inset-0 size-full"
              aria-label="Play video"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={embed.thumb} alt="" className="absolute inset-0 size-full object-cover" />
              <span className="absolute inset-0 bg-black/15 transition group-hover:bg-black/25" />
              <span className="absolute top-1/2 left-1/2 flex size-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 ring-1 ring-white/30 transition group-hover:scale-105">
                <Play className="ml-0.5 size-7 fill-white text-white" />
              </span>
              <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-bold text-white">
                <span className="text-[13px] leading-none text-red-500">▶</span>
                YouTube
              </span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <a
      href={embed.url}
      target="_blank"
      rel="noopener noreferrer"
      className="mt-3 flex items-center gap-3 rounded-2xl border border-line bg-card-2/60 p-3 transition hover:bg-card-2"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={embed.favicon}
        alt=""
        className="size-9 shrink-0 rounded-lg bg-card object-contain p-1"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-extrabold tracking-tight text-ink">
          {embed.domain}
        </span>
        <span className="mt-0.5 block truncate text-[12px] text-ink-3">{embed.label}</span>
      </span>
      <ExternalLink className="size-4 shrink-0 text-ink-3" />
    </a>
  );
}
