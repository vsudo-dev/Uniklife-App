"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Check, Cloud, Eye, Loader2, Video } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { LessonPlayer } from "@/components/learning/lesson-player";
import { fetchDriveStream } from "@/lib/drive-stream";
import { parseDriveStreamUrl, STREAM_HONEST_COPY } from "@/lib/google-drive";
import { driveCall, type DriveStatus } from "@/lib/google-drive-client";
import { cn } from "@/lib/utils";

/* Shown in the lesson editor when the provider is "Google Drive (streamed)". The lesson holds a marker, not a link:
   members get a short-lived URL on the drive-proxy Worker at play time. "Check stream" asks the same function
   members use for that URL and then reads one byte through the Worker, so a green tick proves the whole path
   (access -> Worker -> Google) works for THIS lesson. */
export function DriveStreamPanel({
  lessonId, contentUrl, title, canDrive, onChange,
}: { lessonId: string; contentUrl: string; title: string; canDrive: boolean; onChange: () => void }) {
  const src = parseDriveStreamUrl(contentUrl);
  const [state, setState] = useState<"idle" | "checking" | "ok" | "error">("idle");
  const [detail, setDetail] = useState("");
  const [reconnect, setReconnect] = useState(false);
  const [preview, setPreview] = useState(false);

  // Cheap, no Drive call: has the connection that owns this file been revoked or expired?
  useEffect(() => {
    if (!canDrive) return;
    let off = false;
    driveCall<DriveStatus>("status")
      .then((s) => { if (!off && s.needs_reconnect) setReconnect(true); })
      .catch(() => undefined);
    return () => { off = true; };
  }, [canDrive]);

  async function check() {
    setState("checking");
    setDetail("");
    const r = await fetchDriveStream(lessonId);
    if (!r.ok) {
      setState("error");
      setDetail(r.message);
      if (/course team|temporarily unavailable/i.test(r.message)) setReconnect(true);
      return;
    }
    try {
      const res = await fetch(r.session.url, { headers: { Range: "bytes=0-0" }, cache: "no-store" });
      if (res.status === 206 || res.ok) {
        const total = /\/(\d+)$/.exec(res.headers.get("content-range") ?? "")?.[1];
        setState("ok");
        setDetail(`Playable${total ? ` — ${(Number(total) / 1024 / 1024).toFixed(0)} MB` : ""}. Cache: ${res.headers.get("x-cache") ?? "n/a"}.`);
        return;
      }
      const j = (await res.json().catch(() => null)) as { error?: string } | null;
      setState("error");
      if (j?.error === "drive_reconnect_required") {
        setReconnect(true);
        setDetail("Google access ended (expired or revoked). Reconnect Google, then check again.");
      } else if (j?.error === "drive_quota" || j?.error === "drive_busy") {
        setDetail("Google is limiting downloads for this file right now. Cached parts still play; try again later, or import a copy to R2.");
      } else if (j?.error === "file_unavailable") {
        setDetail("Drive can't find this file for the connected account. Pick the video again.");
      } else if (j?.error === "unsupported_format") {
        setDetail("This file isn't a video format browsers can play. Import a copy to R2 instead.");
      } else {
        setDetail(`The streaming server answered ${res.status}.`);
      }
    } catch {
      setState("error");
      setDetail("Couldn't reach the streaming server (drive.uniklife.dev). Is the Worker deployed?");
    }
  }

  return (
    <div className="space-y-2.5 rounded-xl border border-line bg-card p-3 text-[12.5px] text-ink-2">
      <p className="flex items-center gap-1.5 font-bold text-ink"><Cloud className="size-4 text-brand" /> Streamed from Google Drive</p>
      <p>{STREAM_HONEST_COPY}</p>
      {src ? (
        <p className="text-[11px] text-ink-3">Drive file id: <code>{src.fileId}</code></p>
      ) : (
        <p className="flex items-center gap-1.5 text-danger"><AlertTriangle className="size-3.5" /> This lesson&apos;s Drive marker is damaged. Pick the video again.</p>
      )}
      {reconnect && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-ink-2">
          <AlertTriangle className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">Google access has ended, so this lesson can&apos;t stream. Reconnect Google (it expires after 7 days while the Google app is in &ldquo;Testing&rdquo;).</span>
          {canDrive && <button type="button" className={btn("soft", "sm")} onClick={onChange}>Reconnect Google</button>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn("soft", "sm")} disabled={state === "checking" || !src} onClick={() => void check()}>
          {state === "checking" ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />} Check stream
        </button>
        <button type="button" className={btn("soft", "sm")} disabled={!src} onClick={() => setPreview((p) => !p)}>
          <Eye className="size-3.5" /> {preview ? "Hide preview" : "Preview"}
        </button>
        {canDrive && <button type="button" className={btn("ghost", "sm")} onClick={onChange}>Change video</button>}
        {detail && <span className={cn("text-[11.5px] font-semibold", state === "ok" ? "text-learn" : "text-danger")}>{detail}</span>}
      </div>
      {preview && src ? (
        <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-line bg-black">
          <LessonPlayer url={contentUrl} provider="drive_stream" lessonId={lessonId} title={title} className="!rounded-none" />
        </div>
      ) : (
        <div className="grid aspect-video w-full place-items-center rounded-xl border border-dashed border-line bg-card-2/50 text-ink-3">
          <span className="flex items-center gap-2 text-xs"><Video className="size-4" /> Press Preview to play it the way members will</span>
        </div>
      )}
    </div>
  );
}
