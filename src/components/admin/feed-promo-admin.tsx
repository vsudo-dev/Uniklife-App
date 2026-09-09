"use client";

import { useMemo, useRef } from "react";
import {
  ArrowDown,
  ArrowUp,
  CloudUpload,
  GalleryHorizontal,
  Globe,
  ImagePlus,
  Monitor,
  Plus,
  RotateCcw,
  Ruler,
  Smartphone,
  Sparkles,
  Trash2,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { uploadCmsImage } from "@/lib/cms";
import {
  defaultSurfaces,
  LINK_KIND_META,
  SURFACE_META,
  uidFlip,
  type FeedFlipCard,
  type FeedSurface,
  type FlipLinkKind,
} from "@/lib/feed-promo";
import {
  publishFeedPromo,
  resetFeedPromo,
  setFeedPromo,
  toast,
  updateFeedPromo,
  useStore,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { Kpi, Panel, Pill, SectionHead } from "./widgets";

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-[12px] font-semibold text-ink-2">{label}</span>
      {children}
      {hint ? <span className="block text-[10px] text-ink-3">{hint}</span> : null}
    </label>
  );
}

/**
 * Admin editor for the home-feed flip-card showcase.
 * Edits persist in the local store; Publish writes system_settings.feed_promo.
 * When `embedded`, omits the page-level SectionHead (used inside CMS tabs).
 */
export function FeedPromoAdmin({ embedded = false }: { embedded?: boolean }) {
  const promo = useStore((s) => s.feedPromo);
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const sorted = useMemo(
    () => [...promo.cards].sort((a, b) => a.order - b.order),
    [promo.cards],
  );
  const enabledCount = sorted.filter((c) => c.enabled).length;
  const surfaces = promo.surfaces ?? defaultSurfaces();
  const surfaceOnCount = (Object.keys(SURFACE_META) as FeedSurface[]).filter(
    (k) => surfaces[k],
  ).length;

  function toggleSurface(s: FeedSurface) {
    updateFeedPromo({ surfaces: { ...surfaces, [s]: !surfaces[s] } });
  }

  function updateCard(id: string, patch: Partial<FeedFlipCard>) {
    setFeedPromo({
      ...promo,
      cards: promo.cards.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });
  }

  function moveCard(id: string, dir: -1 | 1) {
    const list = [...promo.cards].sort((a, b) => a.order - b.order);
    const i = list.findIndex((c) => c.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    const a = list[i];
    const b = list[j];
    setFeedPromo({
      ...promo,
      cards: promo.cards.map((c) => {
        if (c.id === a.id) return { ...c, order: b.order };
        if (c.id === b.id) return { ...c, order: a.order };
        return c;
      }),
    });
  }

  function addCard() {
    const maxOrder = promo.cards.reduce((m, c) => Math.max(m, c.order), -1);
    const card: FeedFlipCard = {
      id: uidFlip("fc"),
      title: "New spotlight",
      subtitle: "Short front line",
      backText: "Describe the offer, page, blog or video on the flip side.",
      imageUrl: "",
      accent: "#2563EB",
      badge: "NEW",
      ctaLabel: "Open",
      linkKind: "page",
      href: "/explore",
      enabled: true,
      overlay: true,
      order: maxOrder + 1,
    };
    setFeedPromo({ ...promo, cards: [...promo.cards, card] });
    toast("Flip card added", "success");
  }

  function removeCard(id: string) {
    if (promo.cards.length <= 1) {
      toast("Keep at least one card", "danger");
      return;
    }
    setFeedPromo({ ...promo, cards: promo.cards.filter((c) => c.id !== id) });
  }

  async function onImage(id: string, file: File | null) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast("Choose an image file", "danger");
      return;
    }
    const { url, error } = await uploadCmsImage(file);
    if (error || !url) {
      toast(error ?? "Image upload failed", "danger");
      return;
    }
    updateCard(id, { imageUrl: url });
    toast("Image uploaded", "success");
  }

  const actions = (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={btn("ghost", "sm")} onClick={() => resetFeedPromo()}>
        <RotateCcw className="size-3.5" /> Reset
      </button>
      <button type="button" className={btn("soft", "sm")} onClick={() => void publishFeedPromo()}>
        <CloudUpload className="size-3.5" /> Publish to Supabase
      </button>
      <button type="button" className={btn("primary", "sm")} onClick={addCard}>
        <Plus className="size-3.5" /> Add card
      </button>
    </div>
  );

  return (
    <div className="space-y-4">
      {embedded ? (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold">Flip cards</h2>
            <p className="text-[11px] text-ink-3">Images, pages, blogs, videos & CTAs on the home rail</p>
          </div>
          {actions}
        </div>
      ) : (
        <SectionHead
          title="Feed flip showcase"
          sub="Modern flip cards above the home composer — images, pages, blogs, videos & CTAs"
          actions={actions}
        />
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi label="Cards" value={String(promo.cards.length)} icon={GalleryHorizontal} tone="brand" />
        <Kpi label="Visible on feed" value={String(enabledCount)} icon={Sparkles} tone="success" />
        <Kpi
          label="Autoplay"
          value={promo.autoplayMs > 0 ? `${(promo.autoplayMs / 1000).toFixed(1)}s` : "Off"}
          icon={GalleryHorizontal}
          tone="ai"
        />
      </div>

      <Panel title="Rail settings" sub="Controls the home feed spotlight strip">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card-2/40 px-3 py-2.5">
            <div>
              <p className="text-[13px] font-bold">Show on feed</p>
              <p className="text-[11px] text-ink-3">Hide without deleting cards</p>
            </div>
            <Switch
              on={promo.enabled}
              onToggle={() => updateFeedPromo({ enabled: !promo.enabled })}
              label="Feed showcase"
            />
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card-2/40 px-3 py-2.5">
            <div>
              <p className="text-[13px] font-bold">Auto-flip focus</p>
              <p className="text-[11px] text-ink-3">Briefly reveal the back face</p>
            </div>
            <Switch
              on={promo.autoFlip}
              onToggle={() => updateFeedPromo({ autoFlip: !promo.autoFlip })}
              label="Auto flip"
            />
          </div>
          <Field label={`Crawl speed · rest ${promo.autoplayMs}ms`}>
            <input
              type="range"
              min={0}
              max={9000}
              step={400}
              value={promo.autoplayMs}
              onChange={(e) => updateFeedPromo({ autoplayMs: Number(e.target.value) })}
              className="w-full"
            />
            <span className="text-[10px] text-ink-3">
              Higher = slower news scroll + longer pause between cards · 0 = stop
            </span>
          </Field>
        </div>
      </Panel>

      {/* Per-surface visibility — one config, shown where you choose */}
      <Panel
        title="Where it shows"
        sub={`Visible on ${surfaceOnCount} of 3 surfaces · one showcase, published everywhere`}
      >
        <div className="grid gap-3 sm:grid-cols-3">
          {(Object.keys(SURFACE_META) as FeedSurface[]).map((s) => {
            const Icon = s === "desktop" ? Monitor : s === "mobileApp" ? Smartphone : Globe;
            const on = surfaces[s];
            return (
              <div
                key={s}
                className={cn(
                  "flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 transition",
                  on ? "border-brand/40 bg-brand/[0.05]" : "border-line bg-card-2/40",
                )}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      "flex size-8 items-center justify-center rounded-lg",
                      on ? "bg-brand/15 text-brand" : "bg-card-2 text-ink-3",
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  <div>
                    <p className="text-[13px] font-bold">{SURFACE_META[s].label}</p>
                    <p className="text-[10px] text-ink-3">{SURFACE_META[s].hint}</p>
                  </div>
                </div>
                <Switch on={on} onToggle={() => toggleSurface(s)} label={SURFACE_META[s].label} />
              </div>
            );
          })}
        </div>
        {!promo.enabled && (
          <p className="mt-3 rounded-lg bg-warn/10 px-3 py-2 text-[11px] font-semibold text-warn">
            Master “Show on feed” is off — the rail is hidden on every surface regardless of the
            switches above.
          </p>
        )}
        {surfaceOnCount === 0 && promo.enabled && (
          <p className="mt-3 rounded-lg bg-danger/10 px-3 py-2 text-[11px] font-semibold text-danger">
            All surfaces are off — turn on at least one so the showcase appears somewhere.
          </p>
        )}
      </Panel>

      {/* Architect sizing guide — keeps art crisp across every surface */}
      <Panel title="Recommended sizes" sub="Design covers once, ship everywhere — 4:3 crops the same on all surfaces">
        <div className="grid gap-2 sm:grid-cols-3">
          {[
            {
              icon: Monitor,
              label: "Desktop web",
              card: "252 × 216 px card",
              img: "Cover 1200 × 900 (4:3)",
            },
            {
              icon: Smartphone,
              label: "Mobile app",
              card: "≈ 300 × 254 pt card",
              img: "Cover 1200 × 900 (4:3)",
            },
            {
              icon: Globe,
              label: "Mobile web",
              card: "238 × 200 px card",
              img: "Cover 1200 × 900 (4:3)",
            },
          ].map((r) => (
            <div key={r.label} className="rounded-xl border border-line bg-card-2/40 p-3">
              <p className="flex items-center gap-1.5 text-[12px] font-bold">
                <r.icon className="size-3.5 text-brand" /> {r.label}
              </p>
              <p className="mt-1.5 text-[11px] text-ink-2">{r.card}</p>
              <p className="text-[11px] text-ink-3">{r.img}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 flex items-start gap-1.5 text-[11px] text-ink-3">
          <Ruler className="mt-0.5 size-3.5 shrink-0 text-ink-3" />
          Upload one <b className="mx-1 font-semibold text-ink-2">1200 × 900 px</b> cover per card
          (JPG / PNG / WebP, ~2× for retina). All three surfaces share a 4:3 frame, so the same image
          crops identically — no per-device art needed. Keep the badge + title in the lower-left
          third; that zone stays clear on every size.
        </p>
      </Panel>

      {/* Live strip preview */}
      <div className="card overflow-hidden p-3">
        <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-ink-3 uppercase">
          <Sparkles className="size-3.5 text-brand" /> Live preview · enabled cards
        </p>
        <div className="scroll-rail flex gap-2">
          {sorted
            .filter((c) => c.enabled)
            .map((c) => (
              <div
                key={c.id}
                className="h-24 w-36 shrink-0 overflow-hidden rounded-xl border border-line"
                style={{
                  /* Preview mirrors the real card: no text layer = no darkening
                     gradient either, so the admin sees the artwork as members
                     will. */
                  background: c.imageUrl
                    ? c.overlay === false
                      ? `url(${c.imageUrl}) center/cover`
                      : `linear-gradient(to top, rgba(0,0,0,.7), transparent), url(${c.imageUrl}) center/cover`
                    : `linear-gradient(135deg, ${c.accent}, #09090b)`,
                }}
              >
                {c.overlay === false ? null : (
                  <div className="flex h-full flex-col justify-end p-2 text-white">
                    <p className="truncate text-[11px] font-extrabold">{c.title}</p>
                    <p className="truncate text-[9px] text-white/75">{c.badge}</p>
                  </div>
                )}
              </div>
            ))}
          {enabledCount === 0 && (
            <p className="text-[12px] text-ink-3">No enabled cards — turn one on below.</p>
          )}
        </div>
      </div>

      <div className="space-y-3">
        {sorted.map((card) => (
          <div key={card.id} className={cn("card p-4", !card.enabled && "opacity-60")}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GalleryHorizontal className="size-4 text-brand" />
                <span className="text-[13px] font-bold">Flip card · order {card.order}</span>
                <Pill tone={card.enabled ? "success" : "muted"}>
                  {card.enabled ? "On" : "Off"}
                </Pill>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <button type="button" className={btn("ghost", "sm")} onClick={() => moveCard(card.id, -1)}>
                  <ArrowUp className="size-3.5" />
                </button>
                <button type="button" className={btn("ghost", "sm")} onClick={() => moveCard(card.id, 1)}>
                  <ArrowDown className="size-3.5" />
                </button>
                {/* Overlay layer: on = badge/title/flip; off = the image alone,
                    tap opens the link. Designed posters bring their own text. */}
                <label className="flex items-center gap-1.5 rounded-full bg-card-2 px-2 py-1">
                  <span className="text-[11px] font-semibold text-ink-2">Text layer</span>
                  <Switch
                    on={card.overlay !== false}
                    onToggle={() => updateCard(card.id, { overlay: card.overlay === false })}
                    label="Overlay layer"
                  />
                </label>
                <Switch
                  on={card.enabled}
                  onToggle={() => updateCard(card.id, { enabled: !card.enabled })}
                  label="Card enabled"
                />
                <button type="button" className={btn("ghost", "sm")} onClick={() => removeCard(card.id)}>
                  <Trash2 className="size-3.5 text-danger" />
                </button>
              </div>
            </div>

            <div className="grid gap-3 lg:grid-cols-[1fr_1fr_150px]">
              <div className="space-y-2">
                <Field label="Front title">
                  <input
                    className="input h-9 w-full"
                    value={card.title}
                    onChange={(e) => updateCard(card.id, { title: e.target.value })}
                  />
                </Field>
                <Field label="Front subtitle">
                  <input
                    className="input h-9 w-full"
                    value={card.subtitle}
                    onChange={(e) => updateCard(card.id, { subtitle: e.target.value })}
                  />
                </Field>
                <Field label="Back text">
                  <textarea
                    className="input min-h-[72px] w-full resize-y text-[13px]"
                    value={card.backText}
                    onChange={(e) => updateCard(card.id, { backText: e.target.value })}
                  />
                </Field>
              </div>

              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Badge">
                    <input
                      className="input h-9 w-full"
                      value={card.badge}
                      onChange={(e) => updateCard(card.id, { badge: e.target.value })}
                    />
                  </Field>
                  <Field label="Accent">
                    <input
                      type="color"
                      className="input h-9 w-full cursor-pointer p-1"
                      value={card.accent}
                      onChange={(e) => updateCard(card.id, { accent: e.target.value })}
                    />
                  </Field>
                </div>
                <Field label="CTA label">
                  <input
                    className="input h-9 w-full"
                    value={card.ctaLabel}
                    onChange={(e) => updateCard(card.id, { ctaLabel: e.target.value })}
                  />
                </Field>
                <Field label="Link type" hint={LINK_KIND_META[card.linkKind].hint}>
                  <select
                    className="input h-9 w-full"
                    value={card.linkKind}
                    onChange={(e) =>
                      updateCard(card.id, { linkKind: e.target.value as FlipLinkKind })
                    }
                  >
                    {(Object.keys(LINK_KIND_META) as FlipLinkKind[]).map((k) => (
                      <option key={k} value={k}>
                        {LINK_KIND_META[k].label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Link / path" hint="e.g. /directory or https://…">
                  <input
                    className="input h-9 w-full font-mono text-[12px]"
                    value={card.href}
                    onChange={(e) => updateCard(card.id, { href: e.target.value })}
                    placeholder="/explore"
                  />
                </Field>
              </div>

              <div className="space-y-2">
                <Field label="Cover image">
                  <div
                    className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl border border-dashed border-line bg-card-2"
                    style={
                      card.imageUrl
                        ? {
                            backgroundImage: `url(${card.imageUrl})`,
                            backgroundSize: "cover",
                            backgroundPosition: "center",
                          }
                        : { background: `linear-gradient(135deg, ${card.accent}, #18181b)` }
                    }
                  >
                    {!card.imageUrl && (
                      <ImagePlus className="size-6 text-white/50" />
                    )}
                  </div>
                  <input
                    ref={(el) => {
                      fileRefs.current[card.id] = el;
                    }}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      void onImage(card.id, e.target.files?.[0] ?? null);
                      e.target.value = "";
                    }}
                  />
                  <div className="flex flex-col gap-1">
                    <button
                      type="button"
                      className={btn("soft", "sm", "w-full")}
                      onClick={() => fileRefs.current[card.id]?.click()}
                    >
                      <ImagePlus className="size-3.5" /> Upload
                    </button>
                    {card.imageUrl && (
                      <button
                        type="button"
                        className={btn("ghost", "sm", "w-full")}
                        onClick={() => updateCard(card.id, { imageUrl: "" })}
                      >
                        Clear image
                      </button>
                    )}
                  </div>
                </Field>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
