"use client";

import { useState } from "react";
import { Check, Copy, Loader2, ShieldCheck } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { fetchLessonStream } from "@/lib/secure-stream";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";

/* Shown in the lesson editor when the provider is "Secure video". The video is
   not a link — it is uploaded from the command line (it is a transcode of a big
   file), keyed by this lesson's id. The button asks the same function members
   use for a token, then fetches the master playlist, so a green tick means the
   whole path (access → Worker → R2) works for this lesson. */
export function SecureVideoPanel({ lessonId }: { lessonId: string }) {
  const [state, setState] = useState<"idle" | "checking" | "ok" | "missing" | "error">("idle");
  const [detail, setDetail] = useState("");

  async function check() {
    setState("checking");
    setDetail("");
    const r = await fetchLessonStream(lessonId);
    if (!r.ok) {
      setState("error");
      setDetail(r.message);
      return;
    }
    try {
      const res = await fetch(`${r.session.url}?token=${encodeURIComponent(r.session.playlistToken)}`);
      if (res.ok) {
        const text = await res.text();
        const rungs = (text.match(/#EXT-X-STREAM-INF/g) ?? []).length;
        setState("ok");
        setDetail(`Uploaded and playable — ${rungs} quality level${rungs === 1 ? "" : "s"}.`);
      } else if (res.status === 404) {
        setState("missing");
        setDetail("Nothing uploaded for this lesson yet.");
      } else {
        setState("error");
        setDetail(`The media server answered ${res.status}.`);
      }
    } catch {
      setState("error");
      setDetail("Could not reach the media server (check the Worker is deployed and this site is in its allowed origins).");
    }
  }

  const cmd = `cd backend/scripts/lms-video\n./transcode.sh lesson.mp4 ${lessonId}\nnode upload-to-r2.mjs ./out --video ${lessonId}`;

  return (
    <div className="space-y-3 rounded-xl border border-brand/25 bg-brand/5 p-3.5">
      <div className="flex items-start gap-2">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand" />
        <div className="text-[12.5px] text-ink-2">
          <p className="font-bold text-ink">Secure video — no public link</p>
          <p className="mt-0.5">
            Encrypted, and only members who can open this lesson (enrolled, released, unlocked) get a short-lived stream. There is
            no file URL to copy. Save the episode, then upload the video for this lesson id:
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-lg bg-card px-2.5 py-1.5">
        <span className="text-[11px] font-semibold text-ink-3">Lesson id</span>
        <code className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-ink">{lessonId}</code>
        <button
          type="button"
          className="text-brand hover:underline"
          onClick={() => {
            void navigator.clipboard.writeText(lessonId);
            toast("Lesson id copied", "info");
          }}
          title="Copy lesson id"
        >
          <Copy className="size-3.5" />
        </button>
      </div>

      <pre className="overflow-x-auto rounded-lg bg-card px-3 py-2 font-mono text-[11px] leading-relaxed text-ink-2">{cmd}</pre>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn("soft", "sm")} onClick={() => void check()} disabled={state === "checking"}>
          {state === "checking" ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
          Check upload
        </button>
        {state !== "idle" && state !== "checking" && (
          <span
            className={cn(
              "text-[12px] font-semibold",
              state === "ok" ? "text-success" : state === "missing" ? "text-warning" : "text-danger",
            )}
          >
            {detail}
          </span>
        )}
      </div>
    </div>
  );
}
