"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bookmark,
  BookmarkFilled,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Play,
  Send,
  Share2,
  X,
  ZoomIn,
  ZoomOut,
} from "@/components/ui/icons";
import { FilePreview } from "@/components/media/file-preview";
import { ViewerVideo } from "@/components/media/viewer-video";
import { Avatar } from "@/components/ui/avatar";
import { Verified } from "@/components/ui/badge";
import { ShareSheet } from "@/components/feed/share-sheet";
import { PostTranslate } from "@/components/feed/post-translate";
import { ReactionButton } from "@/components/feed/reaction-picker";
import { ReactionSummary } from "@/components/feed/reaction-summary";
import { lockBodyScroll, onKeyWhileOpen } from "@/lib/dom";
import { formatPostTime, postShareText, postShareUrl } from "@/lib/posts";
import { EditedLabel } from "@/components/feed/edited-label";
import { profilePath } from "@/lib/profiles";
import {
  addComment,
  closeViewer,
  sharePost,
  toast,
  toggleSave,
  useStore,
  viewerGo,
  type FeedPost,
  type MediaItem,
} from "@/lib/store";
import { cn } from "@/lib/utils";

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.35;

/**
 * Fullscreen media viewer — LinkedIn / X / Facebook mobile patterns:
 * - Mobile: full-bleed media, minimal chrome, floating actions, details as bottom sheet
 * - Desktop: media stage + post sidebar (LinkedIn)
 */
export function MediaViewer() {
  const open = useStore((s) => s.viewer.open);
  const items = useStore((s) => s.viewer.items);
  const index = useStore((s) => s.viewer.index);
  const post = useStore((s) => {
    const id = s.viewer.postId;
    if (id) {
      const live = s.posts.find((p) => p.id === id);
      if (live) return live;
    }
    return s.viewer.post;
  });

  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [downloading, setDownloading] = useState(false);
  /** Desktop post panel — never splits mobile media height. */
  const [desktopSidebar, setDesktopSidebar] = useState(true);
  /** Mobile details / comments sheet */
  const [mobileSheet, setMobileSheet] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [shareOpen, setShareOpen] = useState(false);
  const [draft, setDraft] = useState("");

  const touchStart = useRef<{
    x: number;
    y: number;
    dist: number;
    zoom: number;
    ox: number;
    oy: number;
    moved: boolean;
  } | null>(null);
  const dragStart = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const lastTap = useRef(0);
  const indexRef = useRef(index);
  const zoomRef = useRef(zoom);
  const mobileSheetRef = useRef(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const commentsEndRef = useRef<HTMLDivElement>(null);
  indexRef.current = index;
  zoomRef.current = zoom;
  mobileSheetRef.current = mobileSheet;

  const hasPost = !!post;
  const safeIndex = items.length ? ((index % items.length) + items.length) % items.length : 0;
  const item = items[safeIndex] as MediaItem | undefined;

  const resetView = useCallback(() => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setDragging(false);
    dragStart.current = null;
    touchStart.current = null;
  }, []);

  useEffect(() => {
    if (!open) return;
    resetView();
    setDraft("");
    setShareOpen(false);
    setMobileSheet(false);
    setChromeVisible(true);
    // Desktop keeps side panel; mobile is full-bleed only
    try {
      setDesktopSidebar(window.matchMedia("(min-width: 1024px)").matches);
    } catch {
      setDesktopSidebar(true);
    }
    const unlock = lockBodyScroll();
    const prevFocus = document.activeElement as HTMLElement | null;
    const focusRaf = requestAnimationFrame(() => closeBtnRef.current?.focus());
    const offKey = onKeyWhileOpen((e) => {
      // Typing in a comment box must not zoom/navigate; Escape still closes.
      const t = e.target as HTMLElement | null;
      if (
        e.key !== "Escape" &&
        t &&
        (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)
      )
        return;
      if (e.key === "Escape") {
        e.preventDefault();
        if (mobileSheetRef.current) {
          setMobileSheet(false);
          return;
        }
        closeViewer();
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        resetView();
        viewerGo(indexRef.current + 1);
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        resetView();
        viewerGo(indexRef.current - 1);
      }
      if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        setZoom((z) => Math.min(MAX_ZOOM, +(z + ZOOM_STEP).toFixed(2)));
      }
      if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        setZoom((z) => {
          const next = Math.max(MIN_ZOOM, +(z - ZOOM_STEP).toFixed(2));
          if (next <= 1) setOffset({ x: 0, y: 0 });
          return next;
        });
      }
      if (e.key === "0") {
        e.preventDefault();
        resetView();
      }
    });
    return () => {
      cancelAnimationFrame(focusRaf);
      unlock();
      offKey();
      prevFocus?.focus?.();
    };
  }, [open, resetView]);

  useEffect(() => {
    resetView();
  }, [safeIndex, resetView]);

  useEffect(() => {
    const el = stageRef.current;
    if (!open || !el) return;
    const onWheel = (e: WheelEvent) => {
      const cur = items[indexRef.current];
      if (!itemIsZoomable(cur)) return;
      e.preventDefault();
      const dir = e.deltaY > 0 ? -ZOOM_STEP * 0.5 : ZOOM_STEP * 0.5;
      setZoom((z) => {
        const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, +(z + dir).toFixed(2)));
        if (next <= 1) setOffset({ x: 0, y: 0 });
        return next;
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [open, items]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (zoomRef.current <= 1) return;
    if (!itemIsZoomable(items[safeIndex])) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragStart.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
    setDragging(true);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragStart.current || zoomRef.current <= 1) return;
    setOffset({
      x: dragStart.current.ox + (e.clientX - dragStart.current.x),
      y: dragStart.current.oy + (e.clientY - dragStart.current.y),
    });
  };

  const onPointerUp = () => {
    dragStart.current = null;
    setDragging(false);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (!itemIsZoomable(items[safeIndex])) return;
    e.preventDefault();
    e.stopPropagation();
    if (zoom > 1) {
      resetView();
      return;
    }
    setZoom(2);
    const rect = stageRef.current?.getBoundingClientRect();
    if (rect) {
      const cx = e.clientX - rect.left - rect.width / 2;
      const cy = e.clientY - rect.top - rect.height / 2;
      setOffset({ x: -cx * 0.5, y: -cy * 0.5 });
    }
  };

  /** Mobile double-tap zoom (touch) + single tap toggles chrome */
  /**
   * Is this event on the empty space around the media?
   *
   * The letterbox black is not a separate element: the transform wrapper is
   * h-full w-full and fills the stage, so a click beside a portrait image lands on
   * that wrapper. Testing "target === stage" would never be true.
   *
   * So the full-size wrappers are tagged data-viewer-backdrop and this is an EXACT
   * match, not a closest() search. Deliberately inverted from tagging the media:
   * there are six media branches (image, video, video placeholder, doc, doc
   * placeholder, generic placeholder) and tagging each one means a seventh added
   * later silently becomes click-to-dismiss. Matching only the known wrappers
   * fails closed — unknown content is never a backdrop.
   */
  const isBackdropTarget = (target: EventTarget | null): boolean => {
    const el = target as HTMLElement | null;
    if (!el || typeof el.hasAttribute !== "function") return false;
    return el.hasAttribute("data-viewer-backdrop");
  };

  /**
   * Where a backdrop press started, so release can be validated.
   *
   * A bare onClick would dismiss on any release over the black — including the end
   * of a swipe-to-navigate, the end of a zoomed pan, and the end of a text
   * selection drag that happens to finish outside the image. Requiring press and
   * release to both be on the backdrop, within a few pixels, makes it a tap.
   */
  const backdropPress = useRef<{ x: number; y: number } | null>(null);
  /** Beyond this, the gesture was a drag or a swipe and must not dismiss. */
  const TAP_SLOP = 10;

  const onStagePointerDown = (e: React.PointerEvent) => {
    backdropPress.current = isBackdropTarget(e.target)
      ? { x: e.clientX, y: e.clientY }
      : null;
  };

  const onStagePointerUp = (e: React.PointerEvent) => {
    const start = backdropPress.current;
    backdropPress.current = null;
    if (!start) return;
    // Zoomed in, the black is pan headroom — releasing there is the end of a pan.
    if (zoomRef.current > 1) return;
    if (!isBackdropTarget(e.target)) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > TAP_SLOP) return;
    // Do not dismiss the moment someone finishes selecting the caption.
    if (typeof window !== "undefined" && window.getSelection()?.toString()) return;
    closeViewer();
  };

  const handleMediaClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("button, a, input, video")) return;
    // The transform wrapper fills the stage, so this fires for the letterbox black
    // too. Only the media itself should toggle chrome or double-tap zoom.
    if (isBackdropTarget(e.target)) return;
    e.stopPropagation();

    // Double-click already handled; single click toggles chrome when not zoomed
    if (zoom > 1) return;

    const now = Date.now();
    if (now - lastTap.current < 280) {
      lastTap.current = 0;
      // double-tap zoom via mouse synthetic path
      if (itemIsZoomable(items[safeIndex])) {
        setZoom(2);
      }
      return;
    }
    lastTap.current = now;
    window.setTimeout(() => {
      if (Date.now() - lastTap.current >= 260) {
        setChromeVisible((v) => !v);
      }
    }, 270);
  };

  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dist = touchDistance(e.touches[0], e.touches[1]);
      touchStart.current = {
        x: 0,
        y: 0,
        dist,
        zoom: zoomRef.current,
        ox: offset.x,
        oy: offset.y,
        moved: false,
      };
      return;
    }
    if (e.touches.length === 1) {
      touchStart.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        dist: 0,
        zoom: zoomRef.current,
        ox: offset.x,
        oy: offset.y,
        moved: false,
      };
    }
  };

  const onTouchMove = (e: React.TouchEvent) => {
    if (!touchStart.current) return;
    if (e.touches.length === 2 && touchStart.current.dist > 0) {
      e.preventDefault();
      touchStart.current.moved = true;
      const dist = touchDistance(e.touches[0], e.touches[1]);
      const ratio = dist / touchStart.current.dist;
      const next = Math.min(
        MAX_ZOOM,
        Math.max(MIN_ZOOM, +(touchStart.current.zoom * ratio).toFixed(2)),
      );
      setZoom(next);
      if (next <= 1) setOffset({ x: 0, y: 0 });
      return;
    }
    if (e.touches.length === 1) {
      const dx = e.touches[0].clientX - touchStart.current.x;
      const dy = e.touches[0].clientY - touchStart.current.y;
      if (Math.abs(dx) > 8 || Math.abs(dy) > 8) touchStart.current.moved = true;
      if (zoomRef.current > 1) {
        e.preventDefault();
        setOffset({
          x: touchStart.current.ox + dx,
          y: touchStart.current.oy + dy,
        });
      }
    }
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    if (!touchStart.current) return;
    const start = touchStart.current;
    touchStart.current = null;

    // Swipe between media when not zoomed
    if (
      zoomRef.current <= 1 &&
      start.dist === 0 &&
      e.changedTouches[0] &&
      items.length > 1 &&
      start.moved
    ) {
      const dx = e.changedTouches[0].clientX - start.x;
      const dy = e.changedTouches[0].clientY - start.y;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        resetView();
        if (dx > 0) viewerGo(safeIndex - 1);
        else viewerGo(safeIndex + 1);
        return;
      }
    }

    // Double-tap to zoom (touch)
    if (
      zoomRef.current <= 1 &&
      start.dist === 0 &&
      !start.moved &&
      itemIsZoomable(items[safeIndex])
    ) {
      const now = Date.now();
      if (now - lastTap.current < 300) {
        lastTap.current = 0;
        setZoom(2.2);
        setChromeVisible(false);
      } else {
        lastTap.current = now;
        window.setTimeout(() => {
          if (Date.now() - lastTap.current >= 280) {
            setChromeVisible((v) => !v);
          }
        }, 290);
      }
    } else if (zoomRef.current > 1 && start.dist === 0 && !start.moved) {
      // Tap while zoomed → reset (FB/IG style)
      resetView();
      setChromeVisible(true);
    }
  };

  async function downloadCurrent() {
    const cur = items[safeIndex];
    if (!cur?.url) {
      toast("Nothing to download", "info");
      return;
    }
    setDownloading(true);
    try {
      const res = await fetch(cur.url, { mode: "cors" });
      if (!res.ok) throw new Error("fetch failed");
      const blob = await res.blob();
      const ext =
        cur.kind === "video"
          ? "mp4"
          : cur.kind === "gif"
            ? "gif"
            : blob.type.includes("png")
              ? "png"
              : "jpg";
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      // Docs keep their real filename (label) so the extension survives.
      a.download =
        cur.kind === "doc" && /\.\w{2,5}$/.test(cur.label || "")
          ? cur.label
          : `uniklife-${cur.id || safeIndex}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
      toast("Download started", "success");
    } catch {
      try {
        const a = document.createElement("a");
        a.href = cur.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.download = "uniklife-media";
        document.body.appendChild(a);
        a.click();
        a.remove();
        toast("Opened media — save from the browser if needed", "info");
      } catch {
        toast("Couldn’t download this file", "danger");
      }
    } finally {
      setDownloading(false);
    }
  }

  function submitComment() {
    if (!post || !draft.trim()) return;
    addComment(post.id, draft);
    setDraft("");
    requestAnimationFrame(() => {
      commentsEndRef.current?.scrollIntoView({ behavior: "smooth" });
    });
  }

  if (!open || items.length === 0 || !item) return null;

  const multi = items.length > 1;
  const isVideo = item.kind === "video";
  const isImage = item.kind === "image" || item.kind === "gif";
  const zoomable = itemIsZoomable(item);
  const showDesktopSidebar = hasPost && desktopSidebar;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Media viewer"
      className="fixed inset-0 z-[90] flex bg-black lg:flex-row"
    >
      {/* ─── Full-bleed media stage ─── */}
      <div
        className={cn(
          "relative flex min-h-0 min-w-0 flex-1 flex-col",
          showDesktopSidebar && "lg:max-w-[calc(100%-22rem)]",
        )}
      >
        {/* Top chrome — minimal like X / IG */}
        <header
          className={cn(
            "pointer-events-none absolute inset-x-0 top-0 z-30 transition-opacity duration-200",
            "bg-gradient-to-b from-black/70 via-black/25 to-transparent",
            "px-2 pt-[max(0.4rem,env(safe-area-inset-top))] pb-14 sm:px-3",
            chromeVisible || zoom <= 1 ? "opacity-100" : "opacity-0",
          )}
        >
          <div className="pointer-events-auto flex items-center justify-between gap-2">
            <button
              ref={closeBtnRef}
              type="button"
              onClick={closeViewer}
              aria-label="Close"
              className="flex size-10 shrink-0 items-center justify-center rounded-full text-white transition active:bg-white/15 hover:bg-white/15"
            >
              <X className="size-6" strokeWidth={2} />
            </button>

            {multi ? (
              <span className="rounded-full bg-black/40 px-2.5 py-1 text-[12px] font-semibold tabular-nums text-white/90 backdrop-blur-sm">
                {safeIndex + 1} / {items.length}
              </span>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-0.5">
              {zoomable && (
                <>
                  <ToolBtn
                    label="Zoom out"
                    onClick={() =>
                      setZoom((z) => {
                        const next = Math.max(MIN_ZOOM, +(z - ZOOM_STEP).toFixed(2));
                        if (next <= 1) setOffset({ x: 0, y: 0 });
                        return next;
                      })
                    }
                    disabled={zoom <= MIN_ZOOM}
                  >
                    <ZoomOut className="size-[18px]" />
                  </ToolBtn>
                  <ToolBtn label="Reset zoom" onClick={resetView} disabled={zoom === 1}>
                    <span className="text-[12px] font-semibold tabular-nums">{Math.round(zoom * 100)}%</span>
                  </ToolBtn>
                  <ToolBtn
                    label="Zoom in"
                    onClick={() => setZoom((z) => Math.min(MAX_ZOOM, +(z + ZOOM_STEP).toFixed(2)))}
                    disabled={zoom >= MAX_ZOOM}
                  >
                    <ZoomIn className="size-[18px]" />
                  </ToolBtn>
                </>
              )}
              <ToolBtn
                label="Download"
                onClick={() => void downloadCurrent()}
                disabled={downloading || !item.url}
              >
                {downloading ? (
                  <Loader2 className="size-[18px] animate-spin" />
                ) : (
                  <Download className="size-[18px]" />
                )}
              </ToolBtn>
              {hasPost && (
                <ToolBtn
                  label="Post details"
                  onClick={() => {
                    // Desktop: toggle side panel · Mobile: open sheet
                    if (typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches) {
                      setDesktopSidebar((v) => !v);
                    } else {
                      setMobileSheet(true);
                      setChromeVisible(true);
                    }
                  }}
                  className="lg:hidden"
                >
                  <MessageCircle className="size-[18px]" />
                </ToolBtn>
              )}
            </div>
          </div>
        </header>

        {/* Stage */}
        <div
          ref={stageRef}
          className="relative min-h-0 w-full flex-1 touch-none overflow-hidden"
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          onPointerDown={onStagePointerDown}
          onPointerUp={onStagePointerUp}
          onPointerCancel={() => {
            backdropPress.current = null;
          }}
        >
          <div
            data-viewer-backdrop=""
            className="absolute inset-0 flex items-center justify-center"
          >
            {/* Desktop prev/next — hidden on touch phones to avoid clutter */}
            {multi && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    resetView();
                    viewerGo(safeIndex - 1);
                  }}
                  aria-label="Previous"
                  className="absolute left-2 z-20 hidden size-11 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm transition hover:bg-black/60 sm:flex"
                >
                  <ChevronLeft className="size-6" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    resetView();
                    viewerGo(safeIndex + 1);
                  }}
                  aria-label="Next"
                  className="absolute right-2 z-20 hidden size-11 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm transition hover:bg-black/60 sm:flex"
                >
                  <ChevronRight className="size-6" />
                </button>
              </>
            )}

            <div
              data-viewer-backdrop=""
              className={cn(
                "relative h-full w-full",
                zoomable &&
                  (zoom > 1 ? (dragging ? "cursor-grabbing" : "cursor-grab") : "cursor-default"),
              )}
              style={{
                transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${zoom})`,
                transformOrigin: "center center",
                transition: dragging ? "none" : "transform 0.14s ease-out",
                willChange: zoom !== 1 || offset.x || offset.y ? "transform" : "auto",
              }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onDoubleClick={onDoubleClick}
              onClick={handleMediaClick}
            >
              {/* Full viewport fit — no forced padding that shrinks the image */}
              <div
                data-viewer-backdrop=""
                className="flex h-full w-full items-center justify-center"
              >
                {item.url && isVideo ? (
                  <ViewerVideo
                    key={item.id + (item.url || "")}
                    src={item.url}
                    poster={item.thumb || undefined}
                    label={item.label}
                  />
                ) : item.url && isImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={item.id + (item.url || "")}
                    src={item.url}
                    alt={item.label || "Post media"}
                    className="max-h-full max-w-full select-none object-contain"
                    draggable={false}
                    onDragStart={(e) => e.preventDefault()}
                  />
                ) : isVideo ? (
                  <div
                    className={cn(
                      "flex aspect-video w-full max-w-3xl items-center justify-center bg-gradient-to-br",
                      item.grad || "from-slate-800 to-slate-950",
                    )}
                  >
                    <span className="flex size-16 items-center justify-center rounded-full bg-black/45 text-white">
                      <Play className="size-7 fill-current" />
                    </span>
                  </div>
                ) : item.kind === "doc" && item.url ? (
                  // Documents render in-app: pdf via the browser viewer, office
                  // files via the Office web viewer, text inline. White stage —
                  // documents are unreadable letterboxed on black.
                  <div
                    className="flex h-full max-h-[calc(100%-1rem)] w-full max-w-5xl items-center justify-center overflow-hidden rounded-xl bg-card sm:max-h-[calc(100%-2rem)]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <FilePreview
                      url={item.url}
                      name={item.label || "Document"}
                      onDownload={() => void downloadCurrent()}
                    />
                  </div>
                ) : item.kind === "doc" ? (
                  <div className="flex flex-col items-center gap-3 text-white/80">
                    <FileText className="size-16" />
                    <p className="text-sm font-medium">{item.label}</p>
                  </div>
                ) : (
                  <div
                    className={cn(
                      "flex aspect-[4/3] w-full max-w-xl flex-col items-center justify-center gap-3 bg-gradient-to-br",
                      item.grad || "from-slate-800 to-slate-950",
                    )}
                  >
                    <ImageIcon className="size-14 text-white/40" />
                    <p className="px-6 text-center text-sm text-white/70">{item.label}</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Mobile bottom chrome — FB/IG/X style */}
        <div
          className={cn(
            "pointer-events-none absolute inset-x-0 bottom-0 z-30 transition-opacity duration-200 lg:hidden",
            "bg-gradient-to-t from-black/85 via-black/40 to-transparent",
            "px-3 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-16",
            chromeVisible ? "opacity-100" : "opacity-0",
          )}
        >
          {/* Page dots for multi-image */}
          {multi && (
            <div className="pointer-events-none mb-3 flex justify-center gap-1.5">
              {items.map((_, i) => (
                <span
                  key={i}
                  className={cn(
                    "h-1.5 rounded-full transition-all",
                    i === safeIndex ? "w-4 bg-white" : "w-1.5 bg-white/35",
                  )}
                />
              ))}
            </div>
          )}

          {hasPost && post && (
            <div className="pointer-events-auto space-y-2.5">
              {/* Author + caption teaser */}
              <button
                type="button"
                onClick={() => setMobileSheet(true)}
                className="flex w-full items-start gap-2.5 text-left"
              >
                <Avatar name={post.author.name} src={post.author.avatarUrl} size={36} className="ring-2 ring-white/15" />
                <div className="min-w-0 flex-1 pt-0.5">
                  <p className="flex items-center gap-1 text-[13px] font-bold text-white">
                    <span className="truncate">{post.author.name}</span>
                    {post.author.verified && <Verified className="size-3.5 shrink-0 text-white" />}
                  </p>
                  {post.text?.trim() && (
                    <p className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-white/75">
                      {post.text.trim()}
                    </p>
                  )}
                </div>
              </button>

              <div className="flex items-center justify-between gap-2">
                <ReactionSummary post={post} className="!text-white/80 hover:!text-white" />
                <button
                  type="button"
                  onClick={() => setMobileSheet(true)}
                  className="text-[12px] font-semibold text-white/70 tabular-nums"
                >
                  {post.comments + post.commentList.length > 0
                    ? `${post.comments + post.commentList.length} comments`
                    : "Comments"}
                </button>
              </div>

              {/* Action row */}
              <div className="grid grid-cols-4 gap-1 rounded-2xl bg-white/10 p-1 backdrop-blur-md">
                <div className="min-w-0 [&_button]:text-white [&_button]:hover:bg-white/10 [&_button]:hover:text-white">
                  <ReactionButton post={post} compact showLabel={false} />
                </div>
                <button
                  type="button"
                  onClick={() => setMobileSheet(true)}
                  className="flex min-w-0 items-center justify-center rounded-xl py-2 text-white/90 transition active:bg-white/15"
                  aria-label="Comment"
                >
                  <MessageCircle className="size-4 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  className="flex min-w-0 items-center justify-center rounded-xl py-2 text-white/90 transition active:bg-white/15"
                  aria-label="Share"
                >
                  <Share2 className="size-4 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => toggleSave(post.id)}
                  className={cn(
                    "flex min-w-0 items-center justify-center rounded-xl py-2 transition active:bg-white/15",
                    post.saved ? "text-white" : "text-white/90",
                  )}
                  aria-label={post.saved ? "Unsave" : "Save"}
                  aria-pressed={!!post.saved}
                >
                  {post.saved ? <BookmarkFilled className="size-4 shrink-0" /> : <Bookmark className="size-4 shrink-0" />}
                </button>
              </div>
            </div>
          )}

          {/* Non-post media: only dots / empty */}
          {!hasPost && multi && (
            <div className="scroll-rail pointer-events-auto mx-auto flex max-w-sm justify-center gap-1.5">
              {items.map((it, i) => (
                <button
                  key={it.id || i}
                  type="button"
                  onClick={() => {
                    resetView();
                    viewerGo(i);
                  }}
                  aria-label={`View ${i + 1}`}
                  className={cn(
                    "h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-white/10",
                    i === safeIndex ? "ring-2 ring-white" : "opacity-50",
                  )}
                >
                  {it.url && (it.kind === "image" || it.kind === "gif") ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={it.url} alt="" className="size-full object-cover" />
                  ) : (
                    <span className={cn("block size-full bg-gradient-to-br", it.grad)} />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Desktop filmstrip when multi (bottom of stage) */}
        {multi && (
          <div
            className={cn(
              "pointer-events-none absolute inset-x-0 bottom-0 z-20 hidden px-3 pb-4 pt-10 lg:block",
              "bg-gradient-to-t from-black/60 to-transparent",
              chromeVisible ? "opacity-100" : "opacity-0",
            )}
          >
            <div className="pointer-events-auto mx-auto flex max-w-xl justify-center gap-1.5">
              {items.map((it, i) => (
                <button
                  key={it.id || i}
                  type="button"
                  onClick={() => {
                    resetView();
                    viewerGo(i);
                  }}
                  aria-label={`View ${i + 1}`}
                  className={cn(
                    "h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-white/10 transition",
                    i === safeIndex ? "ring-2 ring-white" : "opacity-45 hover:opacity-100",
                  )}
                >
                  {it.url && (it.kind === "image" || it.kind === "gif") ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={it.url} alt="" className="size-full object-cover" />
                  ) : it.url && it.kind === "video" ? (
                    <span className="flex size-full items-center justify-center bg-black/40">
                      <Play className="size-3 fill-white text-white" />
                    </span>
                  ) : (
                    <span className={cn("block size-full bg-gradient-to-br", it.grad)} />
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Desktop post sidebar */}
      {showDesktopSidebar && post && (
        <PostSidebar
          post={post}
          draft={draft}
          setDraft={setDraft}
          onSubmitComment={submitComment}
          commentsEndRef={commentsEndRef}
          onShare={() => setShareOpen(true)}
          onClose={() => setDesktopSidebar(false)}
          className="hidden lg:flex"
        />
      )}

      {/* Mobile details sheet — like FB photo comments drawer */}
      {mobileSheet && post && (
        <MobilePostSheet
          post={post}
          draft={draft}
          setDraft={setDraft}
          onSubmitComment={submitComment}
          commentsEndRef={commentsEndRef}
          onShare={() => setShareOpen(true)}
          onClose={() => setMobileSheet(false)}
        />
      )}

      {post && (
        <ShareSheet
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          title={`${post.author.name}'s post`}
          seed={post.id}
          url={postShareUrl(post.id)}
          text={postShareText(post.author.name, post.text)}
          onShared={() => sharePost(post.id)}
        />
      )}
    </div>
  );
}

function MobilePostSheet({
  post,
  draft,
  setDraft,
  onSubmitComment,
  commentsEndRef,
  onShare,
  onClose,
}: {
  post: FeedPost;
  draft: string;
  setDraft: (v: string) => void;
  onSubmitComment: () => void;
  commentsEndRef: React.RefObject<HTMLDivElement | null>;
  onShare: () => void;
  onClose: () => void;
}) {
  const commentCount = post.comments + post.commentList.length;
  const authUser = useStore((s) => s.authUser);
  const userProfile = useStore((s) => s.userProfile);
  const meLabel =
    (userProfile.name || authUser?.name || "").trim() || (authUser ? "You" : "Guest");
  const authorHref = profilePath({
    id: post.authorId,
    name: post.author.name,
    selfId: authUser?.id,
    selfName: userProfile.name || authUser?.name,
  });
  const timeLabel = formatPostTime(post.time);

  return (
    <div className="fixed inset-0 z-[95] flex flex-col justify-end lg:hidden">
      <button
        type="button"
        aria-label="Close details"
        className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <div
        className={cn(
          "relative flex max-h-[min(78dvh,36rem)] w-full flex-col",
          "rounded-t-[22px] border border-line bg-card shadow-lift",
          "animate-sheet",
        )}
      >
        <div className="flex justify-center pt-2.5" aria-hidden>
          <span className="h-1 w-10 rounded-full bg-line-strong" />
        </div>

        <div className="flex items-start gap-3 border-b border-line px-4 py-3">
          <Link href={authorHref} onClick={closeViewer} className="shrink-0">
            <Avatar name={post.author.name} src={post.author.avatarUrl} size={42} />
          </Link>
          <div className="min-w-0 flex-1">
            <Link
              href={authorHref}
              onClick={closeViewer}
              className="flex items-center gap-1 text-sm font-bold"
            >
              <span className="truncate">{post.author.name}</span>
              {post.author.verified && <Verified />}
            </Link>
            <p className="truncate text-[11px] text-ink-3">
              {[post.author.role, post.author.company].filter(Boolean).join(" · ")}
              {(post.author.role || post.author.company) && " · "}
              {timeLabel}
              {post.editedAt ? (
                <>
                  {" "}
                  <EditedLabel post={post} className="text-[11px]" />
                </>
              ) : null}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-card-2 text-ink-2"
            aria-label="Close"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
          {post.text?.trim() ? (
            <PostTranslate text={post.text} className="!mt-0 mb-3" />
          ) : (
            <p className="mb-3 text-[13px] text-ink-3">No caption</p>
          )}

          <div className="mb-3 flex items-center justify-between gap-2 text-[11px] text-ink-3">
            <ReactionSummary post={post} />
            <span className="tabular-nums">
              {commentCount > 0 && `${commentCount} comments`}
              {commentCount > 0 && post.shares > 0 && " · "}
              {post.shares > 0 && `${post.shares} shares`}
            </span>
          </div>

          <div className="mb-2 grid grid-cols-4 gap-0.5 border-y border-line py-1">
            <div className="min-w-0">
              <ReactionButton post={post} compact showLabel={false} />
            </div>
            <button
              type="button"
              onClick={() => document.getElementById("viewer-m-comment")?.focus()}
              aria-label="Comment"
              className="flex min-w-0 items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-semibold text-ink-2 hover:bg-card-2"
            >
              <MessageCircle className="size-3.5 shrink-0" />
            </button>
            <button
              type="button"
              onClick={onShare}
              aria-label="Share"
              className="flex min-w-0 items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-semibold text-ink-2 hover:bg-card-2"
            >
              <Share2 className="size-3.5 shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => toggleSave(post.id)}
              aria-label={post.saved ? "Unsave" : "Save"}
              aria-pressed={!!post.saved}
              className={cn(
                "flex min-w-0 items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-semibold hover:bg-card-2",
                post.saved ? "text-brand" : "text-ink-2",
              )}
            >
              {post.saved ? <BookmarkFilled className="size-3.5 shrink-0" /> : <Bookmark className="size-3.5 shrink-0" />}
            </button>
          </div>

          <p className="mb-2 text-[11px] font-bold tracking-wide text-ink-3 uppercase">
            Comments
          </p>
          {post.commentList.length === 0 && (
            <p className="py-4 text-center text-[13px] text-ink-3">Be the first to comment.</p>
          )}
          <div className="space-y-3">
            {post.commentList.map((c) => (
              <div key={c.id} className="flex items-start gap-2.5">
                <Avatar name={c.author.name} src={c.author.avatarUrl} size={32} />
                <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm bg-card-2 px-3 py-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-xs font-bold">{c.author.name}</p>
                    <p className="text-[10px] text-ink-3">{c.time === "now" ? "now" : c.time}</p>
                  </div>
                  <p className="text-[13px] leading-snug text-ink">{c.text}</p>
                </div>
              </div>
            ))}
            <div ref={commentsEndRef} />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 border-t border-line px-3 py-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))]">
          <Avatar name={meLabel} src={userProfile.avatarUrl || undefined} size={32} />
          <div className="relative flex-1">
            <input
              id="viewer-m-comment"
              className="input py-2 pr-10 text-[13px]"
              placeholder="Write a comment…"
              value={draft}
              autoFocus
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  onSubmitComment();
                }
              }}
            />
            <button
              type="button"
              onClick={onSubmitComment}
              disabled={!draft.trim()}
              aria-label="Send"
              className="absolute top-1/2 right-2 -translate-y-1/2 text-brand disabled:text-ink-3"
            >
              <Send className="size-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function PostSidebar({
  post,
  draft,
  setDraft,
  onSubmitComment,
  commentsEndRef,
  onShare,
  onClose,
  className,
}: {
  post: FeedPost;
  draft: string;
  setDraft: (v: string) => void;
  onSubmitComment: () => void;
  commentsEndRef: React.RefObject<HTMLDivElement | null>;
  onShare: () => void;
  onClose: () => void;
  className?: string;
}) {
  const commentCount = post.comments + post.commentList.length;
  const timeLabel = formatPostTime(post.time);
  const authUser = useStore((s) => s.authUser);
  const userProfile = useStore((s) => s.userProfile);
  const meLabel =
    (userProfile.name || authUser?.name || "").trim() || (authUser ? "You" : "Guest");
  const authorHref = profilePath({
    id: post.authorId,
    name: post.author.name,
    selfId: authUser?.id,
    selfName: userProfile.name || authUser?.name,
  });

  return (
    <aside
      className={cn(
        "flex w-full flex-col border-line bg-card text-ink",
        "lg:h-full lg:w-[22rem] lg:shrink-0 lg:border-l xl:w-96",
        className,
      )}
    >
      <div className="flex items-start gap-3 border-b border-line px-4 py-3">
        <Link
          href={authorHref}
          className="shrink-0 rounded-full focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
          onClick={closeViewer}
        >
          <Avatar name={post.author.name} src={post.author.avatarUrl} size={44} />
        </Link>
        <div className="min-w-0 flex-1">
          <Link
            href={authorHref}
            onClick={closeViewer}
            className="flex items-center gap-1 text-sm font-bold transition hover:text-brand"
          >
            <span className="truncate">{post.author.name}</span>
            {post.author.verified && <Verified />}
          </Link>
          <p className="truncate text-xs text-ink-3">
            {[post.author.role, post.author.company, post.author.city].filter(Boolean).join(" · ")}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-3">
            <Link href={`/post/${post.id}`} onClick={closeViewer} className="hover:underline">
              {timeLabel}
            </Link>
            {post.editedAt ? (
              <>
                {" "}
                <EditedLabel post={post} className="text-[11px]" />
              </>
            ) : null}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="icon-btn-sm size-8 shrink-0 text-ink-3"
          aria-label="Hide post details"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
        {post.text?.trim() ? (
          <div className="mb-3">
            <PostTranslate text={post.text} className="!mt-0" />
          </div>
        ) : (
          <p className="mb-3 text-[13px] text-ink-3">No caption on this post.</p>
        )}

        <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-ink-3">
          <ReactionSummary post={post} />
          <span className="shrink-0 tabular-nums">
            {commentCount > 0 && `${commentCount} comments`}
            {commentCount > 0 && post.shares > 0 && " · "}
            {post.shares > 0 && `${post.shares} shares`}
          </span>
        </div>

        <div className="space-y-3 border-t border-line pt-3">
          <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">Comments</p>
          {post.commentList.length === 0 && (
            <p className="text-[13px] text-ink-3">Be the first to comment.</p>
          )}
          {post.commentList.map((c) => (
            <div key={c.id} className="flex items-start gap-2.5">
              <Avatar name={c.author.name} src={c.author.avatarUrl} size={32} />
              <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm bg-card-2 px-3 py-2">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-xs font-bold">{c.author.name}</p>
                  <p className="shrink-0 text-[10px] text-ink-3">
                    {c.time === "now" ? "now" : c.time}
                  </p>
                </div>
                <p className="text-[13px] leading-snug text-ink">{c.text}</p>
              </div>
            </div>
          ))}
          <div ref={commentsEndRef} />
        </div>
      </div>

      <div className="shrink-0 border-t border-line bg-card pb-[max(0px,env(safe-area-inset-bottom))]">
        <div className="grid grid-cols-4 gap-0.5 px-1.5 py-1">
          <div className="min-w-0">
            <ReactionButton post={post} compact />
          </div>
          <button
            type="button"
            onClick={() => document.getElementById("viewer-comment-input")?.focus()}
              aria-label="Comment"
            className="flex min-w-0 items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold text-ink-2 transition hover:bg-card-2 hover:text-ink"
          >
            <MessageCircle className="size-3.5 shrink-0" />
            <span className="hidden truncate sm:inline">Comment</span>
          </button>
          <button
            type="button"
            onClick={onShare}
            aria-label="Share"
            className="flex min-w-0 items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold text-ink-2 transition hover:bg-card-2 hover:text-ink"
          >
            <Share2 className="size-3.5 shrink-0" />
            <span className="hidden truncate sm:inline">Share</span>
          </button>
          <button
            type="button"
            onClick={() => toggleSave(post.id)}
            aria-label={post.saved ? "Unsave" : "Save"}
            aria-pressed={!!post.saved}
            className={cn(
              "flex min-w-0 items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition hover:bg-card-2",
              post.saved ? "text-brand" : "text-ink-2 hover:text-ink",
            )}
          >
            {post.saved ? <BookmarkFilled className="size-3.5 shrink-0" /> : <Bookmark className="size-3.5 shrink-0" />}
            <span className="hidden truncate sm:inline">{post.saved ? "Saved" : "Save"}</span>
          </button>
        </div>

        <div className="flex items-center gap-2 border-t border-line px-3 py-2.5">
          <Avatar name={meLabel} src={userProfile.avatarUrl || undefined} size={32} />
          <div className="relative flex-1">
            <input
              id="viewer-comment-input"
              className="input py-2 pr-10 text-[13px]"
              placeholder="Write a comment…"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  onSubmitComment();
                }
              }}
            />
            <button
              type="button"
              onClick={onSubmitComment}
              aria-label="Send comment"
              disabled={!draft.trim()}
              className="absolute top-1/2 right-2 -translate-y-1/2 text-brand disabled:text-ink-3"
            >
              <Send className="size-4" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}

function ToolBtn({
  label,
  onClick,
  disabled,
  children,
  className,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={cn(
        "flex size-10 items-center justify-center rounded-full text-white/90 transition hover:bg-white/15 disabled:opacity-35",
        className,
      )}
    >
      {children}
    </button>
  );
}

function itemIsZoomable(item: { kind: string; url?: string } | undefined) {
  if (!item?.url) return false;
  return item.kind === "image" || item.kind === "gif";
}

function touchDistance(a: React.Touch, b: React.Touch) {
  const dx = a.clientX - b.clientX;
  const dy = a.clientY - b.clientY;
  return Math.hypot(dx, dy);
}
