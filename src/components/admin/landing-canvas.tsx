"use client";

/**
 * The canvas — edit the landing page on the landing page.
 *
 * The list view is the right tool for restructuring a page: every section on one
 * screen, easy to drag across long distances. It is the wrong tool for writing,
 * because a headline in a text input beside eleven other text inputs gives you
 * no idea how it reads at 38px over a photograph. This view is the other half:
 * the real page on the left, the selected section's fields on the right, and the
 * two kept in sync.
 *
 * WHAT THIS IS NOT: a free-form canvas. There is no grid to drop text boxes onto
 * and no absolute positioning. It edits exactly the same blocks the list edits —
 * the same content, the same order, the same stored JSON — so the design system
 * still owns how the page looks. Choosing "see it while you write it" should not
 * have to mean choosing "and you may also wreck the layout".
 *
 * The page is rendered by `LandingRenderer`, the same component the public route
 * uses, through its `wrap` render prop. Nothing here re-implements a section, so
 * nothing here can disagree with production about how one looks.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Loader2,
  Monitor,
  Pencil,
  Save,
  Smartphone,
  Tablet,
  Trash2,
  Upload,
  X,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  BLOCK_META,
  type LandingBlock,
  type LandingLayout,
} from "@/lib/landing";
import { LandingRenderer } from "@/components/marketing/landing-renderer";
import { BlockEditor, blockSummary } from "./landing-fields";

/* --------------------------------- devices -------------------------------- */

/**
 * The three widths worth checking, not a continuous resize handle.
 *
 * Most of this page's layout decisions happen at Tailwind's `sm` (640px) and
 * `lg` (1024px) — the feature grid goes two-up, the needs grid goes four-up, the
 * mobile hero photo appears and disappears. A slider invites hunting for a
 * breakpoint; three buttons land on the ones that exist.
 */
const DEVICES = [
  { id: "desktop", label: "Desktop", icon: Monitor, width: "100%" },
  { id: "tablet", label: "Tablet", icon: Tablet, width: "834px" },
  { id: "phone", label: "Phone", icon: Smartphone, width: "390px" },
] as const;

type DeviceId = (typeof DEVICES)[number]["id"];

/** Shared by the drag handlers — see the note in landing-builder.tsx. */
const drag = { from: -1 };

export function LandingCanvas({
  layout,
  siteName,
  dirty,
  busy,
  onChange,
  onSave,
  onPublish,
  onClose,
}: {
  layout: LandingLayout;
  siteName: string;
  dirty: boolean;
  busy: "save" | "publish" | null;
  onChange: (next: LandingLayout) => void;
  onSave: () => void;
  onPublish: () => void;
  onClose: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [device, setDevice] = useState<DeviceId>("desktop");
  const [dropAt, setDropAt] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const blocks = layout.blocks;
  const selected = useMemo(
    () => blocks.find((b) => b.id === selectedId) ?? null,
    [blocks, selectedId],
  );
  const selectedIndex = selected ? blocks.findIndex((b) => b.id === selected.id) : -1;

  const setBlocks = useCallback(
    (next: LandingBlock[]) => onChange({ ...layout, blocks: next }),
    [layout, onChange],
  );

  const move = useCallback(
    (from: number, to: number) => {
      if (to < 0 || to >= blocks.length || from === to) return;
      const next = [...blocks];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      setBlocks(next);
    },
    [blocks, setBlocks],
  );

  const patch = (id: string, next: LandingBlock) =>
    setBlocks(blocks.map((b) => (b.id === id ? next : b)));

  /* Escape closes the canvas, unless a field has focus — an editor pressing it
     to dismiss a native autocomplete should not lose the whole workspace. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const el = document.activeElement;
      if (el instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) {
        el.blur();
        return;
      }
      onClose();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  /* Selecting from the inspector — or after a move — brings the section into
     view. Without this, reordering a block near the bottom looks like nothing
     happened, because the canvas is still showing the top of the page. */
  useEffect(() => {
    if (!selectedId) return;
    const el = scrollRef.current?.querySelector(`[data-lb="${CSS.escape(selectedId)}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [selectedId, blocks]);

  const wrap = useCallback(
    (block: LandingBlock, node: React.ReactNode, position: number) => (
      <div
        key={block.id}
        data-lb={block.id}
        draggable
        onDragStart={(e) => {
          drag.from = position;
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", String(position));
        }}
        onDragEnd={() => {
          drag.from = -1;
          setDropAt(null);
        }}
        onDragOver={(e) => {
          if (drag.from < 0 || drag.from === position) return;
          e.preventDefault();
          setDropAt(position);
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (drag.from >= 0) move(drag.from, position);
          drag.from = -1;
          setDropAt(null);
        }}
        onClick={() => setSelectedId(block.id)}
        className={cn(
          "lb-canvas-block",
          selectedId === block.id && "is-selected",
          dropAt === position && "is-drop",
        )}
      >
        {node}
        {/* The chrome sits in an overlay that ignores the pointer, so hovering a
            section never blocks a click meant for the section itself. Only the
            buttons inside it opt back in. */}
        <div className="lb-canvas-chrome">
          <span className="lb-canvas-tag">
            <GripVertical className="size-3" />
            {BLOCK_META[block.type].label}
          </span>
          <span className="lb-canvas-tools">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                move(position, position - 1);
              }}
              title="Move up"
              aria-label="Move up"
            >
              <ArrowUp className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                move(position, position + 1);
              }}
              title="Move down"
              aria-label="Move down"
            >
              <ArrowDown className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                patch(block.id, { ...block, hidden: true } as LandingBlock);
              }}
              title="Hide this section"
              aria-label="Hide this section"
            >
              <EyeOff className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedId(block.id);
              }}
              title="Edit"
              aria-label="Edit"
            >
              <Pencil className="size-3.5" />
            </button>
          </span>
        </div>
      </div>
    ),
    [selectedId, dropAt, move, blocks],
  );

  const hidden = blocks.filter((b) => b.hidden);
  const deviceWidth = DEVICES.find((d) => d.id === device)?.width ?? "100%";

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-bg">
      {/* ------------------------------ top bar ----------------------------- */}
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-card px-3 py-2">
        <p className="mr-auto text-[13px] font-bold">
          Canvas
          <span className="ml-2 text-[11.5px] font-normal text-ink-3">
            Click a section to edit it · drag to reorder
          </span>
        </p>

        <div className="flex rounded-[10px] border border-line p-0.5">
          {DEVICES.map((d) => {
            const Icon = d.icon;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => setDevice(d.id)}
                title={d.label}
                aria-label={d.label}
                aria-pressed={device === d.id}
                className={cn(
                  "rounded-[8px] px-2.5 py-1.5 text-ink-3 transition",
                  device === d.id && "bg-card-2 text-ink",
                )}
              >
                <Icon className="size-4" />
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className={btn("outline", "sm")}
          onClick={onSave}
          disabled={busy !== null || !dirty}
        >
          {busy === "save" ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Save className="size-3.5" />
          )}
          Save draft
        </button>
        <button
          type="button"
          className={btn("primary", "sm")}
          onClick={onPublish}
          disabled={busy !== null}
        >
          {busy === "publish" ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Upload className="size-3.5" />
          )}
          Publish
        </button>
        <button type="button" className={btn("soft", "sm")} onClick={onClose}>
          <X className="size-3.5" /> Close
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* ------------------------------ canvas ---------------------------- */}
        <div ref={scrollRef} className="min-w-0 flex-1 overflow-y-auto bg-card-2/40">
          <div
            className="mx-auto min-h-full bg-bg transition-[width] duration-200"
            style={{ width: deviceWidth, maxWidth: "100%" }}
          >
            {/* `lp-revealed` pins every section at its finished state: the
                reveal animation is driven by a scroll timeline on the document,
                and inside this scroll container it never advances. An editor
                would otherwise be writing into invisible sections.

                `lb-canvas` makes every link inert. Clicking "Join free" on the
                canvas has to select the hero, not navigate the admin away from
                the page they are editing. */}
            <div className="lp-revealed lb-canvas" onClickCapture={interceptNavigation}>
              <LandingRenderer layout={layout} siteName={siteName} wrap={wrap} />
            </div>

            {hidden.length ? (
              <div className="border-t border-dashed border-line px-4 py-6">
                <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">
                  Hidden — not on the live page
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {hidden.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => patch(b.id, { ...b, hidden: false } as LandingBlock)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1.5 text-[12px] font-semibold text-ink-2 transition hover:border-brand/30 hover:text-ink"
                    >
                      <Eye className="size-3.5" /> {BLOCK_META[b.type].label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {/* ---------------------------- inspector --------------------------- */}
        <aside className="hidden w-[24rem] shrink-0 overflow-y-auto border-l border-line bg-card lg:block">
          {selected ? (
            <>
              <div className="sticky top-0 z-10 flex items-start gap-2 border-b border-line bg-card px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-bold">{BLOCK_META[selected.type].label}</p>
                  <p className="mt-0.5 truncate text-[11px] text-ink-3">
                    {blockSummary(selected)}
                  </p>
                </div>
                <button
                  type="button"
                  className={btn("ghost", "sm")}
                  onClick={() =>
                    patch(selected.id, {
                      ...selected,
                      hidden: !selected.hidden,
                    } as LandingBlock)
                  }
                  title={selected.hidden ? "Show on the page" : "Hide from the page"}
                  aria-label={selected.hidden ? "Show on the page" : "Hide from the page"}
                >
                  {selected.hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                </button>
                <button
                  type="button"
                  className={btn("ghost", "sm", "text-danger hover:bg-danger/10")}
                  onClick={() => {
                    setBlocks(blocks.filter((b) => b.id !== selected.id));
                    setSelectedId(null);
                  }}
                  title="Remove"
                  aria-label="Remove"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>

              <div className="space-y-3 p-4">
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={btn("soft", "sm", "flex-1")}
                    onClick={() => move(selectedIndex, selectedIndex - 1)}
                    disabled={selectedIndex <= 0}
                  >
                    <ArrowUp className="size-3.5" /> Up
                  </button>
                  <button
                    type="button"
                    className={btn("soft", "sm", "flex-1")}
                    onClick={() => move(selectedIndex, selectedIndex + 1)}
                    disabled={selectedIndex < 0 || selectedIndex >= blocks.length - 1}
                  >
                    <ArrowDown className="size-3.5" /> Down
                  </button>
                  <button
                    type="button"
                    className={btn("soft", "sm")}
                    disabled={BLOCK_META[selected.type].singleton}
                    title={
                      BLOCK_META[selected.type].singleton
                        ? "This section is designed to appear once"
                        : "Duplicate"
                    }
                    onClick={() => {
                      const copy = {
                        ...structuredClone(selected),
                        id: `${selected.type}-${Date.now()}`,
                      } as LandingBlock;
                      const next = [...blocks];
                      next.splice(selectedIndex + 1, 0, copy);
                      setBlocks(next);
                      setSelectedId(copy.id);
                    }}
                  >
                    <Copy className="size-3.5" />
                  </button>
                </div>

                <BlockEditor
                  block={selected}
                  onChange={(next) => patch(selected.id, next)}
                />
              </div>
            </>
          ) : (
            <div className="p-6">
              <p className="text-[13px] font-bold">Nothing selected</p>
              <p className="mt-1 text-[12px] leading-relaxed text-ink-3">
                Click any section on the page to edit what it says. Drag one to move it. Use the
                list view when you want to add a section or restructure the whole page at once.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

/**
 * Swallow navigation originating inside the canvas.
 *
 * Every section is real markup, which means every call to action is a real
 * `<a href>`. On the public page that is the point; here a stray click on "Join
 * the business network" would leave the admin sitting on /signup with an unsaved
 * draft behind them.
 *
 * The first line of defence is CSS — `.lb-canvas a { pointer-events: none }` —
 * so the anchor never receives the click at all and it lands on the block
 * wrapper instead, which is what makes clicking a call to action *select its
 * section*. This handler is the backstop for anything that slips past.
 *
 * It calls `preventDefault` and deliberately NOT `stopPropagation`: stopping
 * propagation in the capture phase would prevent the click ever reaching the
 * block wrapper, so blocking navigation would also have blocked selection —
 * clicking a button-shaped thing would do nothing whatsoever, which reads as a
 * broken editor rather than as a safety feature.
 */
function interceptNavigation(e: React.MouseEvent) {
  if ((e.target as HTMLElement | null)?.closest("a")) e.preventDefault();
}
