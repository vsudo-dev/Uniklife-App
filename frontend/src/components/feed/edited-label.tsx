"use client";

import { useState } from "react";
import { History, Loader2 } from "@/components/ui/icons";
import { Modal } from "@/components/ui/modal";
import { formatEditedAt } from "@/lib/posts";
import { fetchPostHistory, type PostVersion } from "@/lib/post-edits";
import type { FeedPost } from "@/lib/store";
import { cn } from "@/lib/utils";

function when(iso: string | null): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  return new Date(t).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * "· Edited" beside the post time (LinkedIn), with the last edit time on hover
 * and, on click, the edit history (Facebook / X) — anyone who can see the post
 * can open it. Without the 0269 table it still opens, shows the current version
 * and says earlier versions were not recorded; it never errors.
 */
export function EditedLabel({
  post,
  className,
}: {
  post: Pick<FeedPost, "id" | "text" | "attachment" | "editedAt">;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [versions, setVersions] = useState<PostVersion[]>([]);
  const [available, setAvailable] = useState(true);

  if (!post.editedAt) return null;

  async function show() {
    setOpen(true);
    setLoading(true);
    const items = post.attachment?.type === "media" ? (post.attachment.items ?? []) : [];
    const res = await fetchPostHistory(post.id, {
      text: post.text,
      media: items.map((m) => ({ kind: m.kind, url: m.url, label: m.label })),
      editedAt: post.editedAt ?? null,
    });
    setVersions(res.versions);
    setAvailable(res.available);
    setLoading(false);
  }

  return (
    <>
      <span className={cn("text-[12px] text-ink-3", className)} aria-hidden>
        ·
      </span>
      <button
        type="button"
        onClick={() => void show()}
        title={`${formatEditedAt(post.editedAt)} · View edit history`}
        className={cn(
          "shrink-0 text-[12px] font-medium text-ink-3 transition hover:text-ink hover:underline",
          className,
        )}
      >
        Edited
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Edit history"
        sub={formatEditedAt(post.editedAt)}
        icon={<History className="size-[18px]" strokeWidth={2} />}
        size="md"
      >
        {loading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="size-5 animate-spin text-ink-3" />
          </div>
        ) : (
          <ol className="space-y-3">
            {versions.map((v, i) => (
              <li
                key={v.id}
                className={cn(
                  "rounded-2xl border p-3.5",
                  v.current ? "border-brand/30 bg-brand/[0.04]" : "border-line bg-card",
                )}
              >
                <p className="mb-1.5 flex items-center gap-2 text-[11px] font-semibold text-ink-3">
                  <span className={cn(v.current && "text-brand")}>
                    {v.current ? "Current version" : i === versions.length - 1 ? "Original" : "Earlier version"}
                  </span>
                  {v.at ? <span>· {when(v.at)}</span> : null}
                </p>
                {v.text.trim() ? (
                  <p className="text-[14px] leading-relaxed whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">
                    {v.text}
                  </p>
                ) : (
                  <p className="text-[13px] text-ink-3 italic">No text</p>
                )}
                {v.media.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {v.media.map((m, j) =>
                      m.kind === "video" ? (
                        <video
                          key={`${m.url}-${j}`}
                          src={m.url}
                          muted
                          playsInline
                          preload="metadata"
                          className="size-16 rounded-lg border border-line object-cover"
                        />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={`${m.url}-${j}`}
                          src={m.url}
                          alt={m.label || ""}
                          className="size-16 rounded-lg border border-line object-cover"
                        />
                      ),
                    )}
                  </div>
                )}
              </li>
            ))}
            {!available && (
              <li className="px-1 text-[12px] leading-snug text-ink-3">
                Earlier versions of this post weren&apos;t recorded.
              </li>
            )}
          </ol>
        )}
      </Modal>
    </>
  );
}
