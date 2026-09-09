"use client";

/**
 * The landing page builder — Admin → CMS → Landing page.
 *
 * The page is an ordered list of typed blocks. You drag them into order, hide
 * the ones you do not want, edit what each one says, and publish. That is the
 * same model WordPress's block editor uses; what is different here is that a
 * block is a whole designed section rather than a paragraph, so an editor
 * rearranges the page without being able to break how it looks.
 *
 * DRAG AND DROP IS NOT THE ONLY WAY TO REORDER. Every row also carries up and
 * down buttons, because HTML5 drag events do not fire on touch screens at all
 * and are awkward with a keyboard. A builder that can only be operated with a
 * mouse is one an admin cannot use from the tablet they actually carry.
 *
 * Two safety properties are deliberate:
 *
 *   Editing is never live. Changes sit in a draft — its own settings key, not
 *   readable by the public — until Publish is pressed. The homepage cannot be
 *   changed by accident, only on purpose.
 *
 *   Preview is the page. It renders the draft through `LandingRenderer`, the
 *   very component the public route uses, so there is no second implementation
 *   that can disagree with production.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Loader2,
  MousePointerSquareDashed,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { confirmDialog } from "@/lib/confirm";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import {
  BLOCK_META,
  FEATURE_PRESETS,
  FEATURE_PRESET_LABEL,
  blockId,
  defaultLanding,
  newBlock,
  type FeaturePreset,
  type LandingBlock,
  type LandingBlockType,
  type LandingLayout,
} from "@/lib/landing";
import {
  fetchLandingWorkspace,
  publishLanding,
  saveLandingDraft,
} from "@/lib/landing-store";
import { LandingRenderer } from "@/components/marketing/landing-renderer";
import { LandingCanvas } from "./landing-canvas";
import { BlockEditor, blockSummary } from "./landing-fields";
import { Panel, Pill, SectionHead } from "./widgets";

/** Stable, order-independent comparison of two layouts. */
const same = (a: LandingLayout, b: LandingLayout | null) =>
  b != null && JSON.stringify(a) === JSON.stringify(b);

export function LandingBuilder({ siteName = "Uniklife" }: { siteName?: string }) {
  const [draft, setDraft] = useState<LandingLayout | null>(null);
  const [published, setPublished] = useState<LandingLayout | null>(null);
  const [savedDraft, setSavedDraft] = useState<LandingLayout | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"save" | "publish" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [canvas, setCanvas] = useState(false);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const ws = await fetchLandingWorkspace();
    setDraft(ws.draft);
    setSavedDraft(ws.draft);
    setPublished(ws.published);
    setError(ws.error);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = draft ? !same(draft, savedDraft) : false;
  const liveMatchesDraft = draft ? same(draft, published) : false;

  /* ------------------------------ block edits ----------------------------- */

  const setBlocks = useCallback((next: LandingBlock[]) => {
    setDraft((d) => (d ? { ...d, blocks: next } : d));
  }, []);

  const blocks = draft?.blocks ?? [];

  const replaceAt = (i: number, next: LandingBlock) =>
    setBlocks(blocks.map((b, k) => (k === i ? next : b)));

  const move = (from: number, to: number) => {
    if (to < 0 || to >= blocks.length || from === to) return;
    const next = [...blocks];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    setBlocks(next);
  };

  const duplicate = (i: number) => {
    const src = blocks[i];
    // A fresh id, and a deep copy: sharing the content object would make editing
    // the copy silently rewrite the original, which is the classic duplicate bug.
    const copy = {
      ...structuredClone(src),
      id: blockId(src.type),
    } as LandingBlock;
    const next = [...blocks];
    next.splice(i + 1, 0, copy);
    setBlocks(next);
    setOpen(copy.id);
  };

  const remove = async (i: number) => {
    const b = blocks[i];
    const ok = await confirmDialog({
      title: `Remove ${BLOCK_META[b.type].label}?`,
      description: "It disappears from the draft. Nothing changes on the live page until you publish.",
      confirmLabel: "Remove",
      tone: "danger",
    });
    if (!ok) return;
    setBlocks(blocks.filter((_, k) => k !== i));
  };

  const add = (type: LandingBlockType, preset?: FeaturePreset) => {
    const b = newBlock(type, preset);
    setBlocks([...blocks, b]);
    setOpen(b.id);
    setAdding(false);
    // The palette sits at the bottom of a long list, so a new block lands below
    // the fold. Scrolling to it is the difference between "added" and "did that
    // work?".
    requestAnimationFrame(() => {
      document.getElementById(`lb-${b.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  /* -------------------------------- persist ------------------------------- */

  async function onSave() {
    if (!draft) return;
    setBusy("save");
    const { error: err } = await saveLandingDraft(draft);
    setBusy(null);
    if (err) {
      toast(`Could not save: ${err}`, "danger");
      return;
    }
    setSavedDraft(draft);
    toast("Draft saved. The live page is unchanged.", "success");
  }

  async function onPublish() {
    if (!draft) return;
    const hidden = draft.blocks.filter((b) => b.hidden).length;
    const ok = await confirmDialog({
      title: "Publish to unikbiz.com?",
      description: `This replaces the public homepage with ${draft.blocks.length - hidden} visible section${
        draft.blocks.length - hidden === 1 ? "" : "s"
      }. Everyone who visits the site sees it immediately.`,
      confirmLabel: "Publish",
    });
    if (!ok) return;

    setBusy("publish");
    const { error: err } = await publishLanding(draft);
    setBusy(null);
    if (err) {
      toast(`Could not publish: ${err}`, "danger");
      return;
    }
    setPublished(draft);
    setSavedDraft(draft);
    toast("Published. The homepage is live.", "success");
  }

  async function onResetShipped() {
    const ok = await confirmDialog({
      title: "Start again from the shipped page?",
      description: "Every section goes back to the wording and order the site launched with. Your draft is replaced; the live page is untouched until you publish.",
      confirmLabel: "Reset draft",
      tone: "danger",
    });
    if (!ok) return;
    setDraft(defaultLanding());
    setOpen(null);
    toast("Draft reset to the shipped page.", "success");
  }

  async function onDiscard() {
    const ok = await confirmDialog({
      title: "Discard your changes?",
      description: "The draft goes back to what is currently live.",
      confirmLabel: "Discard",
      tone: "danger",
    });
    if (!ok || !published) return;
    setDraft(published);
    setOpen(null);
  }

  /* --------------------------------- render -------------------------------- */

  if (loading) {
    return (
      <div className="card flex items-center gap-2 p-6 text-[13px] text-ink-3">
        <Loader2 className="size-4 animate-spin" /> Loading the landing page…
      </div>
    );
  }

  if (!draft) {
    return (
      <div className="card border border-danger/30 bg-danger/5 p-4 text-[13px]">
        <p className="font-bold text-danger">Could not load the landing page</p>
        <p className="mt-1 text-ink-2">{error}</p>
        <button type="button" className={btn("soft", "sm", "mt-3")} onClick={() => void load()}>
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <SectionHead
        title="Landing page"
        sub="The public homepage at unikbiz.com — drag to reorder, hide what you do not need, publish when it reads right"
        actions={
          <>
            <button type="button" className={btn("ghost", "sm")} onClick={() => void load()}>
              <RefreshCw className="size-3.5" /> Reload
            </button>
            <button type="button" className={btn("soft", "sm")} onClick={() => setCanvas(true)}>
              <MousePointerSquareDashed className="size-3.5" /> Canvas
            </button>
            <button type="button" className={btn("ghost", "sm")} onClick={() => setPreview(true)}>
              <Eye className="size-3.5" /> Preview
            </button>
            <button
              type="button"
              className={btn("outline", "sm")}
              onClick={() => void onSave()}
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
              onClick={() => void onPublish()}
              disabled={busy !== null}
            >
              {busy === "publish" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Upload className="size-3.5" />
              )}
              Publish
            </button>
          </>
        }
      />

      <StatusBar
        dirty={dirty}
        live={liveMatchesDraft}
        neverPublished={published === null}
        error={error}
        onDiscard={published ? () => void onDiscard() : undefined}
        onReset={() => void onResetShipped()}
      />

      <ol className="space-y-2">
        {blocks.map((b, i) => (
          <BlockRow
            key={b.id}
            block={b}
            index={i}
            total={blocks.length}
            expanded={open === b.id}
            onToggle={() => setOpen(open === b.id ? null : b.id)}
            onChange={(next) => replaceAt(i, next)}
            onMove={(dir) => move(i, i + dir)}
            onDrop={(from) => move(from, i)}
            onDuplicate={() => duplicate(i)}
            onRemove={() => void remove(i)}
          />
        ))}
      </ol>

      <Palette
        open={adding}
        onOpen={() => setAdding((v) => !v)}
        present={new Set(blocks.map((b) => b.type))}
        onAdd={add}
      />

      {preview ? (
        <PreviewOverlay layout={draft} siteName={siteName} onClose={() => setPreview(false)} />
      ) : null}

      {/* The canvas edits the SAME draft state this list does — one source of
          truth, so a change made in either shows up in the other the moment you
          switch. Two views, never two copies. */}
      {canvas ? (
        <LandingCanvas
          layout={draft}
          siteName={siteName}
          dirty={dirty}
          busy={busy}
          onChange={setDraft}
          onSave={() => void onSave()}
          onPublish={() => void onPublish()}
          onClose={() => setCanvas(false)}
        />
      ) : null}
    </div>
  );
}

/* -------------------------------- status bar ------------------------------- */

function StatusBar({
  dirty,
  live,
  neverPublished,
  error,
  onDiscard,
  onReset,
}: {
  dirty: boolean;
  live: boolean;
  neverPublished: boolean;
  error: string | null;
  onDiscard?: () => void;
  onReset: () => void;
}) {
  return (
    <div className="card flex flex-wrap items-center gap-3 p-3">
      <div className="min-w-0 flex-1">
        {error ? (
          <p className="flex items-center gap-1.5 text-[12.5px] font-bold text-warning">
            <AlertTriangle className="size-3.5" /> {error}
          </p>
        ) : neverPublished ? (
          <p className="text-[12.5px] text-ink-2">
            <span className="font-bold text-ink">Never published.</span> The site is showing the page
            as it shipped. Publishing replaces it with what you build here.
          </p>
        ) : dirty ? (
          <p className="text-[12.5px] text-ink-2">
            <span className="font-bold text-warning">Unsaved changes.</span> The live page still
            shows the last published version.
          </p>
        ) : live ? (
          <p className="flex items-center gap-1.5 text-[12.5px] text-ink-2">
            <CheckCircle2 className="size-3.5 text-success" />
            <span className="font-bold text-ink">Live.</span> The draft matches the published page.
          </p>
        ) : (
          <p className="text-[12.5px] text-ink-2">
            <span className="font-bold text-ink">Draft saved.</span> Not yet published — the site
            still shows the previous version.
          </p>
        )}
      </div>
      {onDiscard && dirty ? (
        <button type="button" className={btn("ghost", "sm")} onClick={onDiscard}>
          Discard changes
        </button>
      ) : null}
      <button type="button" className={btn("ghost", "sm")} onClick={onReset}>
        <RotateCcw className="size-3.5" /> Reset to shipped page
      </button>
    </div>
  );
}

/* --------------------------------- one row --------------------------------- */

/**
 * The dragged block's index, kept in a module-level ref rather than in
 * `dataTransfer`.
 *
 * Firefox only exposes `dataTransfer.getData` during `drop`, not during
 * `dragover`, so a drop indicator that needs to know what is being dragged
 * cannot read it there. One ref, set on dragstart, is both simpler and works in
 * every browser.
 */
const dragging = { index: -1 };

function BlockRow({
  block,
  index,
  total,
  expanded,
  onToggle,
  onChange,
  onMove,
  onDrop,
  onDuplicate,
  onRemove,
}: {
  block: LandingBlock;
  index: number;
  total: number;
  expanded: boolean;
  onToggle: () => void;
  onChange: (b: LandingBlock) => void;
  onMove: (dir: -1 | 1) => void;
  onDrop: (from: number) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const [over, setOver] = useState<null | "above" | "below">(null);
  const [grabbed, setGrabbed] = useState(false);
  const meta = BLOCK_META[block.type];
  const rowRef = useRef<HTMLLIElement>(null);

  return (
    <li
      id={`lb-${block.id}`}
      ref={rowRef}
      draggable={grabbed}
      onDragStart={(e) => {
        dragging.index = index;
        e.dataTransfer.effectAllowed = "move";
        // Firefox refuses to start a drag unless some data is set.
        e.dataTransfer.setData("text/plain", String(index));
      }}
      onDragEnd={() => {
        dragging.index = -1;
        setGrabbed(false);
        setOver(null);
      }}
      onDragOver={(e) => {
        if (dragging.index < 0 || dragging.index === index) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setOver(dragging.index < index ? "below" : "above");
      }}
      onDragLeave={() => setOver(null)}
      onDrop={(e) => {
        e.preventDefault();
        const from = dragging.index;
        setOver(null);
        if (from >= 0 && from !== index) onDrop(from);
        dragging.index = -1;
      }}
      className={cn(
        "card overflow-hidden p-0 transition",
        block.hidden && "opacity-55",
        grabbed && "ring-2 ring-brand/40",
        over === "above" && "border-t-2 border-t-brand",
        over === "below" && "border-b-2 border-b-brand",
      )}
    >
      <div className="flex items-start gap-2 p-3">
        {/* The handle, not the whole row, starts the drag: a row-wide draggable
            makes it impossible to select text in the fields inside it. */}
        <button
          type="button"
          aria-label={`Drag ${meta.label}`}
          onPointerDown={() => setGrabbed(true)}
          onPointerUp={() => setGrabbed(false)}
          className="mt-0.5 cursor-grab touch-none rounded-md p-1 text-ink-3 hover:bg-card-2 hover:text-ink active:cursor-grabbing"
        >
          <GripVertical className="size-4" />
        </button>

        <button type="button" onClick={onToggle} className="min-w-0 flex-1 text-left">
          <span className="flex items-center gap-2">
            <span className="text-[13.5px] font-bold text-ink">{meta.label}</span>
            {block.hidden ? <Pill tone="muted">Hidden</Pill> : null}
          </span>
          <span className="mt-0.5 block truncate text-[11.5px] text-ink-3">
            {blockSummary(block)}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            className={btn("ghost", "sm")}
            onClick={() => onMove(-1)}
            disabled={index === 0}
            aria-label="Move up"
          >
            ↑
          </button>
          <button
            type="button"
            className={btn("ghost", "sm")}
            onClick={() => onMove(1)}
            disabled={index === total - 1}
            aria-label="Move down"
          >
            ↓
          </button>
          <button
            type="button"
            className={btn("ghost", "sm")}
            onClick={() => onChange({ ...block, hidden: !block.hidden } as LandingBlock)}
            aria-label={block.hidden ? "Show section" : "Hide section"}
            title={block.hidden ? "Show on the page" : "Hide from the page"}
          >
            {block.hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          </button>
          <button
            type="button"
            className={btn("ghost", "sm")}
            onClick={onDuplicate}
            aria-label="Duplicate"
            title={meta.singleton ? "This section is designed to appear once" : "Duplicate"}
            disabled={meta.singleton}
          >
            <Copy className="size-3.5" />
          </button>
          <button
            type="button"
            className={btn("ghost", "sm", "text-danger hover:bg-danger/10")}
            onClick={onRemove}
            aria-label="Remove"
          >
            <Trash2 className="size-3.5" />
          </button>
          <button
            type="button"
            className={btn("ghost", "sm")}
            onClick={onToggle}
            aria-label={expanded ? "Collapse" : "Edit"}
          >
            <ChevronDown className={cn("size-4 transition", expanded && "rotate-180")} />
          </button>
        </div>
      </div>

      {expanded ? (
        <div className="border-t border-line bg-card-2/30 p-4">
          <p className="mb-3 text-[11.5px] text-ink-3">{meta.hint}</p>
          <div className="space-y-3">
            <BlockEditor block={block} onChange={onChange} />
          </div>
        </div>
      ) : null}
    </li>
  );
}

/* --------------------------------- palette --------------------------------- */

function Palette({
  open,
  onOpen,
  present,
  onAdd,
}: {
  open: boolean;
  onOpen: () => void;
  present: Set<LandingBlockType>;
  onAdd: (type: LandingBlockType, preset?: FeaturePreset) => void;
}) {
  const types = useMemo(() => Object.keys(BLOCK_META) as LandingBlockType[], []);

  return (
    <Panel
      title="Add a section"
      sub="Every section keeps its design; you choose what it says and where it sits"
      action={
        <button type="button" className={btn(open ? "soft" : "primary", "sm")} onClick={onOpen}>
          {open ? <X className="size-3.5" /> : <Plus className="size-3.5" />}
          {open ? "Close" : "Add section"}
        </button>
      }
    >
      {open ? (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {types.map((t) => {
            const meta = BLOCK_META[t];
            // Singletons already on the page are shown, not hidden: an editor
            // looking for "the hero" should find it greyed out with a reason,
            // rather than wonder whether the builder supports one at all.
            const used = meta.singleton && present.has(t);
            if (t === "feature") {
              return (
                <div key={t} className="rounded-[12px] border border-line bg-card-2/40 p-3">
                  <p className="text-[13px] font-bold">{meta.label}</p>
                  <p className="mt-0.5 text-[11px] text-ink-3">{meta.hint}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {FEATURE_PRESETS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        className={btn("soft", "sm")}
                        onClick={() => onAdd("feature", p)}
                      >
                        <Plus className="size-3" /> {FEATURE_PRESET_LABEL[p]}
                      </button>
                    ))}
                  </div>
                </div>
              );
            }
            return (
              <button
                key={t}
                type="button"
                disabled={used}
                onClick={() => onAdd(t)}
                className={cn(
                  "rounded-[12px] border border-line bg-card p-3 text-left transition",
                  used
                    ? "cursor-not-allowed opacity-50"
                    : "hover:border-brand/30 hover:bg-card-2",
                )}
              >
                <p className="flex items-center gap-2 text-[13px] font-bold">
                  {meta.label}
                  {used ? <Pill tone="muted">On the page</Pill> : null}
                </p>
                <p className="mt-0.5 text-[11px] text-ink-3">{meta.hint}</p>
              </button>
            );
          })}
        </div>
      ) : null}
    </Panel>
  );
}

/* --------------------------------- preview --------------------------------- */

/**
 * The draft, rendered through the production renderer, over the whole viewport.
 *
 * `lp-*` styles are global and assume they own the width of the page, so the
 * preview takes the whole screen rather than sitting in an admin column — a
 * full-bleed hero inside a 40rem panel would misrepresent every section on the
 * page. Escape closes it, and body scroll is locked while it is open so the
 * admin page behind does not scroll away underneath.
 */
function PreviewOverlay({
  layout,
  siteName,
  onClose,
}: {
  layout: LandingLayout;
  siteName: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-bg">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-card/95 px-4 py-2 backdrop-blur">
        <p className="text-[12.5px] font-bold">
          Preview — draft, not published
          <span className="ml-2 font-normal text-ink-3">Esc to close</span>
        </p>
        <button type="button" className={btn("soft", "sm")} onClick={onClose}>
          <X className="size-3.5" /> Close
        </button>
      </div>
      {/* The public page's own reveal animation is driven by a scroll timeline on
          <body>; inside this scroll container it never fires, so `lp-revealed`
          is set on the wrapper to show every section at its final state. The
          preview is for reading the page, not for watching it animate. */}
      <div className="lp-revealed">
        <LandingRenderer layout={layout} siteName={siteName} />
      </div>
    </div>
  );
}
