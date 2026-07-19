"use client";

/**
 * Full-screen review flow — step through the moderation queue one item at a
 * time (Tinder-style): big media, big verdict buttons, keyboard shortcuts.
 *   ← / →  prev / next        A  keep / approve
 *   H  hide                   R  remove          Esc  close
 */

import { useCallback, useEffect, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  Eye,
  ExternalLink,
  FileText,
  Flag,
  Loader2,
  Package,
  Play,
  RotateCcw,
  ShoppingBag,
  SkipForward,
  Trash2,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Avatar } from "@/components/ui/avatar";
import { relTimeShort } from "@/lib/moderation";
import type { ModAction, ModItem, ModKind } from "@/lib/moderation-queue";
import { cn } from "@/lib/utils";

const KIND: Record<ModKind, { label: string; icon: typeof FileText }> = {
  post: { label: "Post", icon: FileText },
  requirement: { label: "Requirement", icon: ShoppingBag },
  product: { label: "Product", icon: Package },
};

export function ModerationReview({
  items,
  startIndex,
  onClose,
  onAction,
}: {
  items: ModItem[];
  startIndex: number;
  onClose: () => void;
  onAction: (item: ModItem, action: ModAction) => Promise<void>;
}) {
  const [index, setIndex] = useState(startIndex);
  const [mediaIdx, setMediaIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [swipe, setSwipe] = useState<null | "left" | "right">(null);

  const item = items[index];
  const done = index >= items.length;

  useEffect(() => {
    setMediaIdx(0);
  }, [index]);

  const go = useCallback(
    (delta: number) => {
      setSwipe(delta > 0 ? "left" : "right");
      setTimeout(() => {
        setIndex((i) => Math.min(items.length, Math.max(0, i + delta)));
        setSwipe(null);
      }, 160);
    },
    [items.length],
  );

  const act = useCallback(
    async (action: ModAction) => {
      if (!item || busy) return;
      setBusy(true);
      setSwipe(action === "hide" || action === "remove" ? "left" : "right");
      await onAction(item, action);
      setTimeout(() => {
        setBusy(false);
        setIndex((i) => i + 1);
        setSwipe(null);
      }, 200);
    },
    [item, busy, onAction],
  );

  // Keyboard shortcuts
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (done || busy) return;
      const k = e.key.toLowerCase();
      if (k === "arrowright") go(1);
      else if (k === "arrowleft") go(-1);
      else if (k === "h" && item?.status !== "removed") void act("hide");
      else if (k === "r" && item?.status !== "removed") void act("remove");
      else if (k === "a") {
        if (item?.status === "hidden") void act("unhide");
        else if (item?.status === "removed") void act("restore");
        else go(1); // active → keep & next
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, act, done, busy, item]);

  const media = item?.media ?? [];
  const current = media[mediaIdx];

  return (
    <Modal open onClose={onClose} size="xl" bare hideHandle>
      <div className="flex h-[86vh] max-h-[860px] flex-col">
        {/* progress */}
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <span className="text-[12px] font-bold text-ink-2">
            {Math.min(index + 1, items.length)} / {items.length}
          </span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-card-2">
            <div
              className="h-full rounded-full bg-brand transition-all"
              style={{ width: `${(Math.min(index, items.length) / Math.max(1, items.length)) * 100}%` }}
            />
          </div>
          <button type="button" onClick={onClose} className="text-[12px] font-semibold text-ink-3 hover:text-ink">
            Close
          </button>
        </div>

        {done ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
            <span className="flex size-16 items-center justify-center rounded-full bg-success/10 text-success">
              <Check className="size-8" />
            </span>
            <p className="text-[16px] font-extrabold">Queue reviewed</p>
            <p className="max-w-xs text-[13px] text-ink-3">
              You’ve stepped through all {items.length} items. Nice work.
            </p>
            <button type="button" onClick={onClose} className="pill mt-1 bg-ink font-semibold text-bg">
              Done
            </button>
          </div>
        ) : (
          <div
            className={cn(
              "relative flex flex-1 flex-col overflow-hidden transition-all duration-150",
              swipe === "left" && "-translate-x-8 opacity-0",
              swipe === "right" && "translate-x-8 opacity-0",
            )}
          >
            {/* media stage */}
            <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-gradient-to-br from-card-2 to-bg">
              {current ? (
                current.kind === "video" ? (
                  <video
                    key={current.url}
                    src={current.url}
                    controls
                    playsInline
                    className="max-h-full max-w-full object-contain"
                  />
                ) : current.kind === "doc" ? (
                  <a
                    href={current.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex flex-col items-center gap-2 text-ink-2"
                  >
                    <FileText className="size-14" />
                    <span className="text-[13px] font-semibold">Open document</span>
                  </a>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={current.url} alt={current.label ?? ""} className="max-h-full max-w-full object-contain" />
                )
              ) : (
                <div className="flex flex-col items-center gap-2 px-8 text-center text-ink-3">
                  <span className="flex size-14 items-center justify-center rounded-2xl bg-card">
                    {(() => {
                      const KIcon = KIND[item.kind].icon;
                      return <KIcon className="size-6" />;
                    })()}
                  </span>
                  <p className="text-[13px] font-medium">No media — text content</p>
                </div>
              )}

              {/* media carousel controls */}
              {media.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => setMediaIdx((i) => (i - 1 + media.length) % media.length)}
                    className="absolute left-3 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur hover:bg-black/60"
                  >
                    <ChevronLeft className="size-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMediaIdx((i) => (i + 1) % media.length)}
                    className="absolute right-3 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur hover:bg-black/60"
                  >
                    <ChevronRight className="size-5" />
                  </button>
                  <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5">
                    {media.map((m, i) => (
                      <span
                        key={i}
                        className={cn(
                          "size-1.5 rounded-full",
                          i === mediaIdx ? "bg-white" : "bg-white/40",
                        )}
                      />
                    ))}
                  </div>
                </>
              )}

              {/* badges over media */}
              <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                <span className="pill bg-black/50 text-[11px] font-bold text-white backdrop-blur">
                  {KIND[item.kind].label}
                </span>
                {item.status !== "active" && (
                  <span
                    className={cn(
                      "pill text-[11px] font-bold text-white backdrop-blur",
                      item.status === "hidden" ? "bg-warning/80" : "bg-danger/80",
                    )}
                  >
                    {item.status}
                  </span>
                )}
                {item.reported && (
                  <span className="pill inline-flex items-center gap-1 bg-danger/80 text-[11px] font-bold text-white backdrop-blur">
                    <Flag className="size-3" /> reported
                  </span>
                )}
                {media.some((m) => m.kind === "video") && (
                  <span className="pill inline-flex items-center gap-1 bg-black/50 text-[11px] font-bold text-white backdrop-blur">
                    <Play className="size-3" /> video
                  </span>
                )}
              </div>
            </div>

            {/* details */}
            <div className="border-t border-line px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-extrabold">{item.title}</p>
                  <p className="mt-0.5 line-clamp-2 text-[12px] leading-relaxed text-ink-2">{item.preview}</p>
                </div>
                {item.href && (
                  <a href={item.href} target="_blank" rel="noreferrer" className="pill shrink-0 bg-card-2 text-[12px] font-semibold text-ink-2 hover:text-ink">
                    <ExternalLink className="size-3.5" /> Open
                  </a>
                )}
              </div>
              {item.reportReason && (
                <p className="mt-1.5 text-[11px] font-semibold text-danger">Report reason: {item.reportReason}</p>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-ink-3">
                <span className="inline-flex items-center gap-1.5">
                  <Avatar name={item.authorName} size={18} /> {item.authorName}
                </span>
                <span aria-hidden>·</span>
                <span>{relTimeShort(item.createdAt)} ago</span>
                <span aria-hidden>·</span>
                <span>{item.meta}</span>
              </div>
            </div>

            {/* verdict bar */}
            <div className="flex items-center gap-2 border-t border-line px-4 py-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => go(1)}
                className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-card-2 text-[13px] font-bold text-ink-2 hover:text-ink"
              >
                <SkipForward className="size-4" /> Skip
              </button>

              {item.status === "removed" ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void act("restore")}
                  className="flex h-11 flex-[2] items-center justify-center gap-1.5 rounded-xl bg-success text-[13px] font-extrabold text-white hover:opacity-90"
                >
                  {busy ? <Loader2 className="size-4 animate-spin" /> : <RotateCcw className="size-4" />} Restore
                </button>
              ) : (
                <>
                  {item.status === "hidden" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void act("unhide")}
                      className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-success text-[13px] font-extrabold text-white hover:opacity-90"
                    >
                      <Eye className="size-4" /> Unhide
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void act("hide")}
                      className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-warning text-[13px] font-extrabold text-white hover:opacity-90"
                    >
                      <EyeOff className="size-4" /> Hide
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void act("remove")}
                    className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-danger text-[13px] font-extrabold text-white hover:opacity-90"
                  >
                    {busy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Remove
                  </button>
                </>
              )}
            </div>
            <p className="pb-2 text-center text-[10px] text-ink-3">
              ← → navigate · A keep · H hide · R remove · Esc close
            </p>
          </div>
        )}
      </div>
    </Modal>
  );
}
