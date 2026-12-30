"use client";

import { useEffect, useRef } from "react";
import type { VideoHTMLAttributes } from "react";

/* Admin lesson previews render a video URL straight from resolvePlayback() — which
   returns Bunny Stream / any other .m3u8 (HLS) link exactly like a plain .mp4, since
   that is the right answer for the member-facing player (NativeMediaPlayer), which
   already loads hls.js itself. The four admin preview surfaces (chapter preview,
   episode list preview, "Edit Episode" preview, Live Learner Preview, course cinema
   preview) instead dropped that src straight into a bare <video>, which has no native
   ability to decode an HLS manifest outside Safari — so every admin preview of an
   HLS-hosted lesson sat frozen at 0:00 or errored, independent of video length.

   This component is a drop-in <video> replacement: identical props and native
   controls, but it attaches hls.js when the src is HLS, exactly like
   native-media-player.tsx's own (separate, proven) logic. Kept deliberately small
   and dependency-free rather than reusing the full NativeMediaPlayer here, since
   these preview boxes do not want its custom chrome, secure/DRM paths or the
   concurrent-stream gate — only working playback. */

const HLS_JS_SRC = "https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js";

function isHlsSrc(url: string): boolean {
  return /\.m3u8($|\?)/i.test(url);
}

/* Bunny's edge answers a request carrying both Accept-Encoding and a Range header
   (sent by the browser's cache layer on any retried/interrupted fetch) with a 206
   that still claims Content-Encoding: br/gzip — undecodable, net::ERR_CONTENT_DECODING_FAILED.
   A fresh, unique URL on every load can never collide with a cached partial response,
   so this retry can never trigger it. Mirrors native-media-player.tsx's bustHlsUrl(). */
function bustHlsUrl(url: string): string {
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}_hlsb=${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type HlsCtor = any;

async function loadHlsJs(): Promise<HlsCtor | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any;
  if (!w.Hls) {
    await new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = HLS_JS_SRC;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("hls.js failed to load"));
      document.head.appendChild(s);
    });
  }
  return w.Hls ?? null;
}

type Props = Omit<VideoHTMLAttributes<HTMLVideoElement>, "src"> & { src: string };

/** Same props as a plain <video>, but can actually play an .m3u8 source. */
export function HlsPreviewVideo({ src, ...rest }: Props) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!src) {
      el.removeAttribute("src");
      el.load();
      return;
    }

    let cancelled = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let hls: any = null;

    async function wire() {
      if (!el) return;
      if (isHlsSrc(src)) {
        try {
          const Hls = await loadHlsJs();
          if (cancelled || !el) return;
          // Never gate on canPlayType: Chromium falsely answers "maybe" for this
          // MIME type without being able to decode it, which would skip hls.js
          // entirely. Hls.isSupported() is a real MediaSource capability check.
          if (Hls?.isSupported()) {
            hls = new Hls({ enableWorker: true });
            hls.loadSource(bustHlsUrl(src));
            hls.attachMedia(el);
            return;
          }
        } catch {
          /* fall through to the plain src assignment below */
        }
      }
      if (!cancelled) el.src = src;
    }
    void wire();

    return () => {
      cancelled = true;
      try {
        hls?.destroy?.();
      } catch {
        /* ignore */
      }
      if (el) {
        el.removeAttribute("src");
        el.load();
      }
    };
    // Re-wire only when the source identity actually changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  return <video ref={ref} {...rest} />;
}
