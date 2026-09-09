"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Loader2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import {
  clampCropView,
  DEFAULT_CROP_VIEW,
  exportCroppedBlob,
  loadImageFromFile,
  paintCropPreview,
  type CropView,
} from "@/lib/image-crop";
import { slotPreset, type ImageSlot } from "@/lib/image-presets";
import { cn } from "@/lib/utils";

type Props = {
  open: boolean;
  file: File | null;
  slot: ImageSlot;
  onClose: () => void;
  /** Called with the final cropped blob (exact outW×outH). */
  onApply: (blob: Blob) => void | Promise<void>;
};

/**
 * Full-screen-ish crop editor: pan, zoom, exact aspect, live preview,
 * then export to the slot’s target pixel size before upload.
 */
export function ImageCropEditor({ open, file, slot, onClose, onApply }: Props) {
  const preset = slotPreset(slot);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<CropView>(DEFAULT_CROP_VIEW);
  const [frame, setFrame] = useState({ w: 320, h: 320 / preset.aspect });
  const [natural, setNatural] = useState({ w: 0, h: 0 });

  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  // Size the crop frame to the stage width while keeping aspect.
  useEffect(() => {
    if (!open) return;
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const maxW = Math.min(el.clientWidth - 8, 560);
      const maxH = Math.min(window.innerHeight * 0.42, 380);
      let w = maxW;
      let h = w / preset.aspect;
      if (h > maxH) {
        h = maxH;
        w = h * preset.aspect;
      }
      setFrame({ w: Math.round(w), h: Math.round(h) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, preset.aspect]);

  // Load file into image element.
  useEffect(() => {
    if (!open || !file) {
      imgRef.current = null;
      setNatural({ w: 0, h: 0 });
      setView(DEFAULT_CROP_VIEW);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setView(DEFAULT_CROP_VIEW);
    void loadImageFromFile(file)
      .then((img) => {
        if (cancelled) return;
        imgRef.current = img;
        setNatural({ w: img.naturalWidth, h: img.naturalHeight });
        setLoading(false);
      })
      .catch((e) => {
        if (cancelled) return;
        setError((e as Error).message || "Could not open image");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, file]);

  const paint = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || frame.w < 8) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(frame.w * dpr);
    canvas.height = Math.round(frame.h * dpr);
    canvas.style.width = `${frame.w}px`;
    canvas.style.height = `${frame.h}px`;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    paintCropPreview(ctx, img, view, frame.w, frame.h, dpr);
  }, [frame.h, frame.w, view]);

  useEffect(() => {
    paint();
  }, [paint, natural]);

  function setViewClamped(next: CropView) {
    if (!imgRef.current) {
      setView(next);
      return;
    }
    setView(
      clampCropView(next, imgRef.current.naturalWidth, imgRef.current.naturalHeight, frame.w, frame.h),
    );
  }

  function onPointerDown(e: React.PointerEvent) {
    if (!imgRef.current) return;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, ox: view.offsetX, oy: view.offsetY };
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x;
    const dy = e.clientY - drag.current.y;
    setViewClamped({
      zoom: view.zoom,
      offsetX: drag.current.ox + dx,
      offsetY: drag.current.oy + dy,
    });
  }

  function onPointerUp() {
    drag.current = null;
  }

  function onWheel(e: React.WheelEvent) {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.08 : 0.08;
    setViewClamped({ ...view, zoom: view.zoom + delta });
  }

  async function apply() {
    const img = imgRef.current;
    if (!img) return;
    setApplying(true);
    setError(null);
    try {
      const blob = await exportCroppedBlob(img, view, preset, frame.w, frame.h);
      await onApply(blob);
    } catch (e) {
      setError((e as Error).message || "Export failed");
      setApplying(false);
      return;
    }
    setApplying(false);
  }

  const outLabel = useMemo(
    () => `${preset.outW}×${preset.outH}px · ${preset.mime === "image/jpeg" ? "JPEG" : "WebP"}`,
    [preset],
  );

  return (
    <Modal
      open={open}
      onClose={() => {
        if (applying) return;
        onClose();
      }}
      title={preset.label}
      sub={`${preset.hint} · exports at ${outLabel}`}
      size="xl"
      layer="nested"
      footer={
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[11px] text-ink-3">
            Drag to reposition · scroll or slider to zoom · then apply crop
          </p>
          <div className="flex gap-2">
            <button type="button" className={btn("outline", "md")} onClick={onClose} disabled={applying}>
              Cancel
            </button>
            <button
              type="button"
              className={btn("primary", "md")}
              onClick={() => void apply()}
              disabled={applying || loading || !!error || !imgRef.current}
            >
              {applying ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
              Apply & continue
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Stage */}
        <div
          ref={stageRef}
          className="flex flex-col items-center justify-center rounded-2xl bg-[#0a0a0c] px-2 py-4"
        >
          {loading ? (
            <div className="flex h-48 items-center gap-2 text-[13px] text-white/60">
              <Loader2 className="size-5 animate-spin" /> Loading image…
            </div>
          ) : error ? (
            <div className="px-4 py-12 text-center text-[13px] text-danger">{error}</div>
          ) : (
            <div
              className="relative touch-none select-none"
              style={{ width: frame.w, height: frame.h }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onWheel={onWheel}
            >
              <canvas
                ref={canvasRef}
                className={cn(
                  "block cursor-grab active:cursor-grabbing",
                  preset.shape === "circle" && "rounded-full",
                  preset.shape === "rounded" && "rounded-[22%]",
                  preset.shape === "wide" && "rounded-xl",
                )}
              />
              {/* Crop guide ring */}
              <div
                className={cn(
                  "pointer-events-none absolute inset-0 ring-2 ring-white/80 ring-inset",
                  preset.shape === "circle" && "rounded-full",
                  preset.shape === "rounded" && "rounded-[22%]",
                  preset.shape === "wide" && "rounded-xl",
                )}
              />
              {/* Rule-of-thirds grid */}
              <div
                className={cn(
                  "pointer-events-none absolute inset-0 opacity-30",
                  preset.shape === "circle" && "overflow-hidden rounded-full",
                  preset.shape === "rounded" && "overflow-hidden rounded-[22%]",
                  preset.shape === "wide" && "overflow-hidden rounded-xl",
                )}
              >
                <div className="absolute inset-y-0 left-1/3 w-px bg-white" />
                <div className="absolute inset-y-0 left-2/3 w-px bg-white" />
                <div className="absolute inset-x-0 top-1/3 h-px bg-white" />
                <div className="absolute inset-x-0 top-2/3 h-px bg-white" />
              </div>
            </div>
          )}
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={btn("soft", "sm")}
            disabled={!imgRef.current}
            onClick={() => setViewClamped({ ...view, zoom: view.zoom - 0.15 })}
          >
            <ZoomOut className="size-3.5" />
          </button>
          <label className="flex min-w-0 flex-1 items-center gap-2">
            <span className="shrink-0 text-[11px] font-semibold text-ink-3">Zoom</span>
            <input
              type="range"
              min={1}
              max={4}
              step={0.01}
              value={view.zoom}
              disabled={!imgRef.current}
              onChange={(e) => setViewClamped({ ...view, zoom: Number(e.target.value) })}
              className="w-full"
            />
            <span className="w-10 shrink-0 text-right text-[11px] font-bold tabular-nums text-ink-2">
              {view.zoom.toFixed(2)}×
            </span>
          </label>
          <button
            type="button"
            className={btn("soft", "sm")}
            disabled={!imgRef.current}
            onClick={() => setViewClamped({ ...view, zoom: view.zoom + 0.15 })}
          >
            <ZoomIn className="size-3.5" />
          </button>
          <button
            type="button"
            className={btn("ghost", "sm")}
            disabled={!imgRef.current}
            onClick={() => setView(DEFAULT_CROP_VIEW)}
          >
            <RotateCcw className="size-3.5" /> Reset
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <MetaTile label="Output size" value={`${preset.outW} × ${preset.outH}`} />
          <MetaTile label="Aspect ratio" value={aspectLabel(preset.aspect)} />
          <MetaTile
            label="Source"
            value={natural.w ? `${natural.w} × ${natural.h}` : "—"}
          />
        </div>

        {/* How it will look */}
        <div className="rounded-xl border border-line bg-card-2/40 p-3">
          <p className="mb-2 text-[11px] font-bold tracking-wide text-ink-3 uppercase">Preview</p>
          <div className="flex items-end gap-4">
            <div
              className={cn(
                "overflow-hidden bg-[#0a0a0c] ring-1 ring-line",
                preset.shape === "circle" && "size-16 rounded-full",
                preset.shape === "rounded" && "size-16 rounded-[28%]",
                preset.shape === "wide" && "h-14 w-40 rounded-lg",
              )}
            >
              <canvas
                ref={(el) => {
                  if (!el || !imgRef.current || !natural.w) return;
                  const img = imgRef.current;
                  const dpr = 1;
                  const fw = preset.shape === "wide" ? 160 : 64;
                  const fh = preset.shape === "wide" ? 56 : 64;
                  el.width = fw;
                  el.height = fh;
                  el.style.width = `${fw}px`;
                  el.style.height = `${fh}px`;
                  const ctx = el.getContext("2d");
                  if (!ctx) return;
                  // Map main view to this mini frame aspect
                  const miniAspect = fw / fh;
                  const mainAspect = frame.w / frame.h;
                  // Reuse same pan/zoom with proportional frame
                  const scaleFrame = miniAspect === mainAspect
                    ? { w: fw, h: fh }
                    : { w: fw, h: fw / preset.aspect };
                  paintCropPreview(ctx, img, view, scaleFrame.w, scaleFrame.h, dpr);
                }}
                key={`${view.zoom}-${view.offsetX}-${view.offsetY}-${natural.w}-${frame.w}`}
              />
            </div>
            <p className="text-[12px] leading-relaxed text-ink-3">
              This is the exact crop that will upload. Faces and logos look best when centred in the frame.
            </p>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function MetaTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-card px-3 py-2">
      <p className="text-[10px] font-semibold tracking-wide text-ink-3 uppercase">{label}</p>
      <p className="mt-0.5 text-[13px] font-bold tabular-nums">{value}</p>
    </div>
  );
}

function aspectLabel(aspect: number) {
  if (Math.abs(aspect - 1) < 0.01) return "1∶1";
  if (Math.abs(aspect - 3) < 0.01) return "3∶1";
  if (Math.abs(aspect - 16 / 9) < 0.01) return "16∶9";
  return aspect.toFixed(2);
}
