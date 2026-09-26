"use client";

/**
 * Rich link embed for post bodies — YouTube facade (thumbnail → iframe) and a
 * favicon link card for everything else. Renders nothing without a URL.
 */
import { useEffect, useMemo, useState } from "react";
import { ExternalLink, Play } from "@/components/ui/icons";
import { detectEmbed } from "@/lib/link-embed";
import { cn } from "@/lib/utils";

/** Instagram's mark, drawn rather than fetched so the badge never waits on a request. */
function InstagramGlyph() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-3 fill-none stroke-white stroke-2">
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="17.6" cy="6.4" r="1.1" className="fill-white stroke-0" />
    </svg>
  );
}

export function LinkEmbed({ text }: { text?: string }) {
  const embed = useMemo(() => detectEmbed(text || ""), [text]);
  const [play, setPlay] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const [vimeoThumb, setVimeoThumb] = useState<string | null>(null);

  // Vimeo is the one provider with no thumbnail at a guessable URL. Its oEmbed
  // endpoint is public and keyless, so one small fetch buys a real cover; if it
  // fails the card still works, just without artwork.
  const oembedUrl = embed?.kind === "vimeo" ? embed.oembedUrl : null;
  useEffect(() => {
    if (!oembedUrl) return;
    let live = true;
    fetch(oembedUrl)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { thumbnail_url?: string } | null) => {
        if (live && d?.thumbnail_url) setVimeoThumb(d.thumbnail_url);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [oembedUrl]);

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

  if (embed.kind === "instagram") {
    const label = embed.variant === "reel" ? "Reel" : embed.variant === "tv" ? "IGTV" : "Post";
    return (
      <div className="mt-3 overflow-hidden rounded-2xl border border-line">
        {play ? (
          // Instagram's embed brings its own chrome (header, caption, actions),
          // so it gets a generous fixed height rather than a video aspect ratio —
          // a 9:16 box would crop the caption off every reel.
          <iframe
            src={embed.embedUrl}
            title={`Instagram ${label}`}
            allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
            allowFullScreen
            scrolling="no"
            className={cn(
              "w-full border-0 bg-card",
              embed.portrait ? "h-[680px] max-h-[82vh]" : "h-[560px] max-h-[75vh]",
            )}
          />
        ) : (
          <button
            type="button"
            onClick={() => setPlay(true)}
            className="group relative block w-full bg-black"
            aria-label={`Play Instagram ${label}`}
          >
            {/* The cover comes from Instagram's own redirect, so it can fail for
                a private or deleted post. `coverFailed` swaps in the brand
                gradient rather than leaving a broken image in the feed. */}
            <span className={cn("relative block w-full", embed.portrait ? "aspect-[4/5]" : "aspect-square")}>
              {coverFailed ? (
                <span
                  className="absolute inset-0"
                  style={{
                    background:
                      "radial-gradient(circle at 30% 107%, #fdf497 0%, #fd5949 45%, #d6249f 60%, #285AEB 90%)",
                  }}
                />
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={embed.thumb}
                  alt=""
                  loading="lazy"
                  onError={() => setCoverFailed(true)}
                  className="absolute inset-0 size-full object-cover"
                />
              )}
              <span className="absolute inset-0 bg-black/15 transition group-hover:bg-black/25" />
              <span className="absolute top-1/2 left-1/2 flex size-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 ring-1 ring-white/30 transition group-hover:scale-105">
                <Play className="ml-0.5 size-7 fill-white text-white" />
              </span>
              <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-bold text-white">
                <InstagramGlyph />
                Instagram {label}
              </span>
            </span>
          </button>
        )}
      </div>
    );
  }

  if (embed.kind === "vimeo") {
    return (
      <div className="mt-3 overflow-hidden rounded-2xl border border-line bg-black">
        <div className="relative aspect-video w-full">
          {play ? (
            <iframe
              src={embed.embedUrl}
              title="Vimeo video"
              allow="autoplay; fullscreen; picture-in-picture"
              allowFullScreen
              className="absolute inset-0 size-full"
            />
          ) : (
            <button
              type="button"
              onClick={() => setPlay(true)}
              className="group absolute inset-0 grid size-full place-items-center bg-[#1ab7ea]/10"
              aria-label="Play video"
            >
              {vimeoThumb ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={vimeoThumb} alt="" className="absolute inset-0 size-full object-cover" />
              ) : null}
              <span className="absolute inset-0 bg-black/15 transition group-hover:bg-black/25" />
              <span className="relative flex size-16 items-center justify-center rounded-full bg-black/60 ring-1 ring-white/30 transition group-hover:scale-105">
                <Play className="ml-0.5 size-7 fill-white text-white" />
              </span>
              <span className="absolute bottom-2.5 left-2.5 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-bold text-white">
                Vimeo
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
