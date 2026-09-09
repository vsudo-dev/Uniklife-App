"use client";

/**
 * FilePreview — one in-app renderer for every file type the platform stores,
 * used by the feed MediaViewer (doc attachments) and the Locker preview modal.
 *
 * Rendering strategy per family:
 * - image / svg / gif  → <img>   (SVG via <img> is inert — no script execution)
 * - video              → <video controls>
 * - audio              → <audio controls>
 * - pdf                → <iframe> (every evergreen browser ships a PDF viewer)
 * - text/code/csv/json → fetched and shown in a <pre> (capped at 300 KB)
 * - office (doc/x, ppt/x, xls/x, odt…) → Microsoft Office web viewer iframe.
 *   The viewer's servers fetch the URL, so the file transits Microsoft — fine
 *   for public feed media; Locker callers mint a short-lived signed URL and
 *   accept that tradeoff to get true in-app viewing.
 * - everything else    → icon + download affordance
 */

import { useEffect, useState } from "react";
import {
  Download,
  FileArchive,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileType,
  FileVideo,
  Loader2,
  Presentation,
} from "@/components/ui/icons";
import { cn } from "@/lib/utils";

export type PreviewFamily =
  | "image"
  | "video"
  | "audio"
  | "pdf"
  | "office"
  | "text"
  | "archive"
  | "other";

const EXT_FAMILY: Record<string, PreviewFamily> = {
  png: "image", jpg: "image", jpeg: "image", webp: "image", gif: "image",
  avif: "image", heic: "image", heif: "image", svg: "image", bmp: "image", ico: "image",
  mp4: "video", webm: "video", mov: "video", m4v: "video", mkv: "video", "3gp": "video",
  mp3: "audio", wav: "audio", m4a: "audio", ogg: "audio", aac: "audio", flac: "audio",
  pdf: "pdf",
  doc: "office", docx: "office", ppt: "office", pptx: "office",
  xls: "office", xlsx: "office", odt: "office", odp: "office", ods: "office",
  txt: "text", md: "text", csv: "text", json: "text", log: "text", xml: "text",
  js: "text", ts: "text", tsx: "text", css: "text", html: "text", sql: "text", yml: "text", yaml: "text",
  zip: "archive", rar: "archive", "7z": "archive", tar: "archive", gz: "archive",
};

/** Classify by mime first, then filename extension. */
export function previewFamily(mime?: string, name?: string): PreviewFamily {
  const m = (mime || "").toLowerCase();
  if (m.startsWith("image/")) return "image";
  if (m.startsWith("video/")) return "video";
  if (m.startsWith("audio/")) return "audio";
  if (m === "application/pdf") return "pdf";
  if (/officedocument|msword|ms-excel|ms-powerpoint|opendocument/.test(m)) return "office";
  if (m.startsWith("text/") || m === "application/json") return "text";
  if (/zip|rar|7z|tar|gzip/.test(m)) return "archive";
  const ext = (name || "").split(".").pop()?.toLowerCase() || "";
  return EXT_FAMILY[ext] ?? "other";
}

export function familyIcon(family: PreviewFamily, name?: string) {
  const ext = (name || "").split(".").pop()?.toLowerCase() || "";
  // Extension wins for the document sub-types — a .csv classifies as "text"
  // (we preview it inline) but still reads as a spreadsheet to the user.
  if (/^(xlsx?|ods|csv)$/.test(ext)) return FileSpreadsheet;
  if (/^(pptx?|odp)$/.test(ext)) return Presentation;
  if (ext === "pdf") return FileType;
  if (family === "image") return FileImage;
  if (family === "video") return FileVideo;
  if (family === "audio") return FileAudio;
  if (family === "archive") return FileArchive;
  return FileText;
}

const TEXT_CAP = 300 * 1024;

export function FilePreview({
  url,
  name,
  mime,
  className,
  onDownload,
}: {
  url: string;
  name: string;
  mime?: string;
  className?: string;
  /** Shown on the fallback card for families we can't render inline. */
  onDownload?: () => void;
}) {
  const family = previewFamily(mime, name);
  const [text, setText] = useState<string | null>(null);
  const [textErr, setTextErr] = useState(false);

  useEffect(() => {
    if (family !== "text") return;
    let live = true;
    setText(null);
    setTextErr(false);
    fetch(url)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`${r.status}`))))
      .then((t) => {
        if (!live) return;
        setText(t.length > TEXT_CAP ? t.slice(0, TEXT_CAP) + "\n\n… (truncated preview)" : t);
      })
      .catch(() => live && setTextErr(true));
    return () => {
      live = false;
    };
  }, [family, url]);

  if (family === "image") {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt={name}
        className={cn("max-h-full max-w-full select-none object-contain", className)}
        draggable={false}
      />
    );
  }

  if (family === "video") {
    return (
      <video
        src={url}
        controls
        playsInline
        className={cn("max-h-full max-w-full object-contain outline-none", className)}
      />
    );
  }

  if (family === "audio") {
    return (
      <div className={cn("flex w-full max-w-md flex-col items-center gap-4 p-6", className)}>
        <FileAudio className="size-14 text-ink-3" />
        <p className="max-w-full truncate text-sm font-semibold text-ink">{name}</p>
        <audio src={url} controls className="w-full" />
      </div>
    );
  }

  if (family === "pdf") {
    return (
      <iframe
        src={`${url}#view=FitH`}
        title={name}
        className={cn("h-full w-full border-0 bg-white", className)}
      />
    );
  }

  if (family === "office") {
    return (
      <iframe
        src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}`}
        title={name}
        className={cn("h-full w-full border-0 bg-white", className)}
      />
    );
  }

  if (family === "text") {
    return (
      <div className={cn("h-full w-full overflow-auto bg-card p-4", className)}>
        {text === null && !textErr ? (
          <div className="flex h-full items-center justify-center text-ink-3">
            <Loader2 className="size-6 animate-spin" />
          </div>
        ) : textErr ? (
          <FallbackCard name={name} family={family} onDownload={onDownload} />
        ) : (
          <pre className="text-[12.5px] leading-relaxed whitespace-pre-wrap break-words text-ink">
            {text}
          </pre>
        )}
      </div>
    );
  }

  return <FallbackCard name={name} family={family} onDownload={onDownload} className={className} />;
}

function FallbackCard({
  name,
  family,
  onDownload,
  className,
}: {
  name: string;
  family: PreviewFamily;
  onDownload?: () => void;
  className?: string;
}) {
  const Icon = familyIcon(family, name);
  return (
    <div className={cn("flex flex-col items-center gap-3 p-8 text-center", className)}>
      <span className="flex size-16 items-center justify-center rounded-2xl bg-card-2 ring-1 ring-line">
        <Icon className="size-8 text-ink-3" />
      </span>
      <p className="max-w-xs truncate text-sm font-semibold text-ink">{name}</p>
      <p className="text-[12px] text-ink-3">No inline preview for this file type.</p>
      {onDownload && (
        <button
          type="button"
          onClick={onDownload}
          className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-[13px] font-bold text-white transition hover:opacity-90"
        >
          <Download className="size-4" /> Download
        </button>
      )}
    </div>
  );
}
