"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  CloudUpload,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  ImagePlus,
  Layers,
  Layout,
  Monitor,
  Pencil,
  Plus,
  RotateCcw,
  Smartphone,
  Sparkles,
  Trash2,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Field } from "@/components/ui/modal";
import { uploadCmsImage } from "@/lib/cms";
import { copyTextToClipboard } from "@/lib/posts";
import {
  defaultFixedBanner,
  defaultSurfaces,
  isPlatformEligible,
  isUserLevelEligible,
  LINK_KIND_META,
  PUBLISH_TARGET_META,
  SHOWCASE_BANNER,
  SHOWCASE_CARD,
  SURFACE_META,
  uidFlip,
  USER_LEVEL_TARGETS,
  type FeedBanner,
  type FeedFlipCard,
  type FeedSurface,
  type FlipLinkKind,
  type PromoBannerMode,
  type PublishTarget,
} from "@/lib/feed-promo";
import {
  isFeedPromoDirty,
  publishFeedPromo,
  resetFeedPromo,
  setFeedPromo,
  toast,
  updateFeedPromo,
  useStore,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { Pill, SectionHead } from "./widgets";

const QUICK_LINK_PRESETS = [
  { label: "Events", href: "/events" },
  { label: "Market", href: "/market" },
  { label: "Directory", href: "/directory" },
  { label: "Refer & Earn", href: "/refer" },
  { label: "Learning", href: "/learn" },
  { label: "Communities", href: "/communities" },
];

export function FeedPromoAdmin({ embedded = false }: { embedded?: boolean }) {
  const promo = useStore((s) => s.feedPromo);
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const bannerFileRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Active top-level tab: "banners" (main), "cards" (sliding showcase rail), or "settings"
  const [activeTab, setActiveTab] = useState<"banners" | "cards" | "settings">("banners");

  const [openBanner, setOpenBanner] = useState<string | null>(null);
  const [openCard, setOpenCard] = useState<string | null>(null);
  const [previewDevice, setPreviewDevice] = useState<Record<string, "desktop" | "mobile">>({});
  const [publishing, setPublishing] = useState(false);
  const [bannerFilter, setBannerFilter] = useState<"all" | "active" | "web" | "mobile" | "app">("all");

  // In-memory clipboard for Clone / Copy / Paste actions
  const [bannerClipboard, setBannerClipboard] = useState<FeedBanner | null>(null);
  const [cardClipboard, setCardClipboard] = useState<FeedFlipCard | null>(null);

  /* Unpublished edits live only in memory. Warn before the page is closed or
     reloaded with some pending, and say so on screen. */
  const dirty = isFeedPromoDirty();
  useEffect(() => {
    if (!dirty) return;
    const onLeave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [dirty]);

  // Normalize banners array
  const banners = useMemo(() => {
    if (Array.isArray(promo.banners) && promo.banners.length > 0) {
      return [...promo.banners].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    }
    if (promo.banner) {
      return [defaultFixedBanner({ ...promo.banner, id: promo.banner.id || "bn_1" })];
    }
    return [defaultFixedBanner()];
  }, [promo.banners, promo.banner]);

  const sortedCards = useMemo(
    () => [...promo.cards].sort((a, b) => a.order - b.order),
    [promo.cards],
  );

  const surfaces = promo.surfaces ?? defaultSurfaces();

  // Filtered banners for display
  const filteredBanners = useMemo(() => {
    return banners.filter((b) => {
      if (bannerFilter === "active") return b.enabled;
      if (bannerFilter === "web") return isPlatformEligible(b.publishTarget, "desktop");
      if (bannerFilter === "mobile") return isPlatformEligible(b.publishTarget, "mobileWeb");
      if (bannerFilter === "app") return isPlatformEligible(b.publishTarget, "mobileApp");
      return true;
    });
  }, [banners, bannerFilter]);

  function commitBanners(newBanners: FeedBanner[]) {
    const sorted = [...newBanners].map((b, idx) => ({ ...b, order: idx }));
    setFeedPromo({
      ...promo,
      banners: sorted,
      banner: sorted[0] || defaultFixedBanner(),
    });
  }

  function toggleSurface(s: FeedSurface) {
    updateFeedPromo({ surfaces: { ...surfaces, [s]: !surfaces[s] } });
  }

  // ---------------------------------------------------------------------------
  // Banner Operations: Add, Clone, Copy, Paste, Move, Remove, Update
  // ---------------------------------------------------------------------------
  function addBanner() {
    const maxOrder = banners.reduce((m, b) => Math.max(m, b.order ?? 0), -1);
    const newBanner = defaultFixedBanner({
      id: uidFlip("bn"),
      title: "New showcase banner",
      subtitle: "Tap to explore",
      mode: "image",
      imageUrl: "",
      overlay: false,
      publishTarget: "all",
      userLevels: ["all"],
      order: maxOrder + 1,
    });
    commitBanners([...banners, newBanner]);
    setOpenBanner(newBanner.id);
    toast("New banner added — configure and click Publish", "success");
  }

  function cloneBanner(id: string) {
    const target = banners.find((b) => b.id === id);
    if (!target) return;
    const cloned: FeedBanner = {
      ...target,
      id: uidFlip("bn"),
      title: `${target.title || "Banner"} (Copy)`,
      order: (target.order ?? 0) + 0.5,
    };
    commitBanners([...banners, cloned]);
    setOpenBanner(cloned.id);
    toast("Banner duplicated successfully", "success");
  }

  async function copyBanner(banner: FeedBanner) {
    setBannerClipboard(banner);
    await copyTextToClipboard(JSON.stringify(banner, null, 2));
    toast("Banner copied to clipboard", "success");
  }

  async function pasteBanner() {
    let source = bannerClipboard;
    if (!source && typeof navigator !== "undefined" && navigator.clipboard?.readText) {
      try {
        const text = await navigator.clipboard.readText();
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === "object" && (parsed.imageUrl !== undefined || parsed.mode)) {
          source = parsed as FeedBanner;
        }
      } catch {
        // clipboard text was not valid JSON banner
      }
    }
    if (!source) {
      toast("No banner copied yet. Click Copy on any banner first.", "danger");
      return;
    }
    const maxOrder = banners.reduce((m, b) => Math.max(m, b.order ?? 0), -1);
    const pasted: FeedBanner = {
      ...source,
      id: uidFlip("bn"),
      title: `${source.title || "Banner"} (Pasted)`,
      order: maxOrder + 1,
    };
    commitBanners([...banners, pasted]);
    setOpenBanner(pasted.id);
    toast("Banner pasted successfully", "success");
  }

  function updateBanner(id: string, patch: Partial<FeedBanner>) {
    commitBanners(
      banners.map((b) => {
        if (b.id !== id) return b;
        return {
          ...b,
          ...patch,
          placements: { ...b.placements, ...(patch.placements ?? {}) },
        };
      }),
    );
  }

  function moveBanner(id: string, dir: -1 | 1) {
    const i = banners.findIndex((b) => b.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= banners.length) return;
    const next = [...banners];
    const temp = next[i];
    next[i] = next[j];
    next[j] = temp;
    commitBanners(next);
  }

  function removeBanner(id: string) {
    if (banners.length <= 1) {
      toast("Keep at least one banner configured", "danger");
      return;
    }
    commitBanners(banners.filter((b) => b.id !== id));
    toast("Banner removed", "info");
  }

  async function onBannerImageUpload(id: string, file: File | null) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast("Please choose an image file (PNG, JPG, WebP)", "danger");
      return;
    }
    const { url, error } = await uploadCmsImage(file);
    if (error || !url) {
      toast(error ?? "Image upload failed", "danger");
      return;
    }
    updateBanner(id, { imageUrl: url, mode: "image" });
    toast("Banner image uploaded successfully!", "success");
  }

  // ---------------------------------------------------------------------------
  // Sliding Cards Operations: Add, Clone, Copy, Paste, Move, Remove, Update
  // ---------------------------------------------------------------------------
  function addCard() {
    const maxOrder = promo.cards.reduce((m, c) => Math.max(m, c.order), -1);
    const card: FeedFlipCard = {
      id: uidFlip("fc"),
      title: "New card",
      subtitle: "",
      backText: "",
      imageUrl: "",
      accent: "#14406E",
      badge: "",
      ctaLabel: "Open",
      linkKind: "page",
      href: "/events",
      enabled: true,
      overlay: true,
      order: maxOrder + 1,
      publishTarget: "all",
      userLevels: ["all"],
    };
    setFeedPromo({ ...promo, cards: [...promo.cards, card] });
    setOpenCard(card.id);
    toast("Card added — upload a picture and click Publish", "success");
  }

  function cloneCard(id: string) {
    const target = promo.cards.find((c) => c.id === id);
    if (!target) return;
    const cloned: FeedFlipCard = {
      ...target,
      id: uidFlip("fc"),
      title: `${target.title || "Card"} (Copy)`,
      order: target.order + 0.5,
    };
    const next = [...promo.cards, cloned].sort((a, b) => a.order - b.order).map((c, i) => ({ ...c, order: i }));
    setFeedPromo({ ...promo, cards: next });
    setOpenCard(cloned.id);
    toast("Card duplicated successfully", "success");
  }

  async function copyCard(card: FeedFlipCard) {
    setCardClipboard(card);
    await copyTextToClipboard(JSON.stringify(card, null, 2));
    toast("Card copied to clipboard", "success");
  }

  async function pasteCard() {
    let source = cardClipboard;
    if (!source && typeof navigator !== "undefined" && navigator.clipboard?.readText) {
      try {
        const text = await navigator.clipboard.readText();
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === "object" && parsed.id) {
          source = parsed as FeedFlipCard;
        }
      } catch {
        // clipboard text was not valid JSON
      }
    }
    if (!source) {
      toast("No card copied yet. Click Copy on any card first.", "danger");
      return;
    }
    const maxOrder = promo.cards.reduce((m, c) => Math.max(m, c.order), -1);
    const pasted: FeedFlipCard = {
      ...source,
      id: uidFlip("fc"),
      title: `${source.title || "Card"} (Pasted)`,
      order: maxOrder + 1,
    };
    setFeedPromo({ ...promo, cards: [...promo.cards, pasted] });
    setOpenCard(pasted.id);
    toast("Card pasted successfully", "success");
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

  function removeCard(id: string) {
    if (promo.cards.length <= 1) {
      toast("Keep at least one card", "danger");
      return;
    }
    setFeedPromo({ ...promo, cards: promo.cards.filter((c) => c.id !== id) });
    toast("Card removed", "info");
  }

  async function onCardImage(id: string, file: File | null) {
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
    toast("Picture added — press Publish to go live", "success");
  }

  async function publish() {
    setPublishing(true);
    await publishFeedPromo();
    setPublishing(false);
  }

  const publishBar = (
    <div className="flex flex-wrap items-center gap-2">
      {dirty && (
        <span className="rounded-full bg-warn/15 px-2 py-0.5 text-[11px] font-semibold text-warn">
          Unpublished changes
        </span>
      )}
      <button
        type="button"
        className={btn("ghost", "sm")}
        onClick={() => resetFeedPromo()}
      >
        <RotateCcw className="size-3.5" />
        <span>Reset Defaults</span>
      </button>
      <button
        type="button"
        className={btn("primary", "sm")}
        onClick={() => void publish()}
        disabled={publishing}
      >
        <CloudUpload className="size-3.5" />
        <span>{publishing ? "Publishing…" : "Publish Changes"}</span>
      </button>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* ── Header ────────────────────────────────────────────────────────── */}
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
          <div>
            <h3 className="text-sm font-bold tracking-tight text-ink">Feed Showcase & Banners</h3>
            <p className="mt-0.5 text-xs text-ink-3">
              Configure hero artwork banners and sliding discovery cards across website and mobile app.
            </p>
          </div>
          {publishBar}
        </div>
      ) : (
        <SectionHead
          title="Feed Showcase & Banners"
          sub="Configure hero artwork banners and sliding discovery cards across website and mobile app"
          actions={publishBar}
        />
      )}

      {/* ── Segmented Tab Strip (Platform Standard) ───────────────────────── */}
      <div
        role="tablist"
        className="-mx-1 flex flex-wrap gap-0.5 rounded-2xl bg-card-2/80 p-1 touch-manipulation"
      >
        <button
          role="tab"
          type="button"
          aria-selected={activeTab === "banners"}
          onClick={() => setActiveTab("banners")}
          className={cn("seg-tab", activeTab === "banners" ? "seg-tab-active" : "seg-tab-idle")}
        >
          <span>Showcase Banners</span>
          <span
            className={cn(
              "ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
              activeTab === "banners" ? "bg-ink/10 text-ink" : "bg-card text-ink-2",
            )}
          >
            {banners.length}
          </span>
        </button>

        <button
          role="tab"
          type="button"
          aria-selected={activeTab === "cards"}
          onClick={() => setActiveTab("cards")}
          className={cn("seg-tab", activeTab === "cards" ? "seg-tab-active" : "seg-tab-idle")}
        >
          <span>Discover Rail</span>
          <span
            className={cn(
              "ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
              activeTab === "cards" ? "bg-ink/10 text-ink" : "bg-card text-ink-2",
            )}
          >
            {sortedCards.length}
          </span>
        </button>

        <button
          role="tab"
          type="button"
          aria-selected={activeTab === "settings"}
          onClick={() => setActiveTab("settings")}
          className={cn("seg-tab", activeTab === "settings" ? "seg-tab-active" : "seg-tab-idle")}
        >
          <span>Display Settings</span>
        </button>
      </div>

      {/* ───────────────────────────────────────────────────────────────────────
          TAB 1: SHOWCASE BANNERS
      ─────────────────────────────────────────────────────────────────────── */}
      {activeTab === "banners" && (
        <section className="space-y-3.5">
          {/* Quick Filter & Action Bar */}
          <div className="card flex flex-wrap items-center justify-between gap-3 p-3">
            {/* Filter Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-semibold text-ink-3">Filter:</span>
              {(
                [
                  { id: "all", label: `All (${banners.length})` },
                  { id: "active", label: `Live (${banners.filter((b) => b.enabled).length})` },
                  { id: "web", label: "Desktop Web" },
                  { id: "mobile", label: "Mobile Web" },
                  { id: "app", label: "App" },
                ] as const
              ).map((f) => {
                const active = bannerFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setBannerFilter(f.id)}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors",
                      active
                        ? "bg-ink text-card shadow-soft"
                        : "bg-card text-ink-2 border border-line hover:border-line-strong hover:text-ink",
                    )}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>

            {/* Banner Actions: Add & Paste */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={pasteBanner}
                className={btn("soft", "sm")}
                title="Paste banner from clipboard or memory"
              >
                <Copy className="size-3.5 text-ink-3" />
                <span>
                  {bannerClipboard
                    ? `Paste (${bannerClipboard.title?.slice(0, 10) || "Banner"}…)`
                    : "Paste Banner"}
                </span>
              </button>

              <button
                type="button"
                onClick={addBanner}
                className={btn("primary", "sm")}
              >
                <Plus className="size-3.5" />
                <span>Add Banner</span>
              </button>
            </div>
          </div>

          {/* List of Banners */}
          <div className="space-y-3">
            {filteredBanners.length === 0 ? (
              <div className="card flex flex-col items-center justify-center p-8 text-center">
                <p className="text-xs font-semibold text-ink-2">No banners match this filter.</p>
                <p className="mt-0.5 text-xs text-ink-3">
                  Switch to &ldquo;All&rdquo; or click Add Banner to create one.
                </p>
                <button type="button" onClick={addBanner} className={btn("primary", "sm", "mt-3")}>
                  <Plus className="size-3.5" /> Add Banner
                </button>
              </div>
            ) : null}

            {filteredBanners.map((banner, index) => {
              const isEditing = openBanner === banner.id;
              const targetMeta = PUBLISH_TARGET_META[banner.publishTarget] || PUBLISH_TARGET_META.all;
              const isAllUsers =
                !banner.userLevels ||
                banner.userLevels.length === 0 ||
                banner.userLevels.includes("all");
              const deviceMode = previewDevice[banner.id] || "desktop";

              return (
                <div
                  key={banner.id}
                  className={cn(
                    "card overflow-hidden transition-all duration-150",
                    isEditing && "border-line-strong ring-1 ring-line-strong",
                    !banner.enabled && !isEditing && "opacity-65",
                  )}
                >
                  {/* ── Banner Summary Row ──────────────────────────────────── */}
                  <div className="flex flex-wrap items-center gap-3 p-3">
                    {/* Thumbnail Preview */}
                    <div
                      className="relative h-14 w-32 shrink-0 overflow-hidden rounded-lg border border-line bg-card-2 shadow-soft"
                      style={
                        banner.mode === "image" && banner.imageUrl
                          ? {
                              backgroundImage: `url(${banner.imageUrl})`,
                              backgroundSize: "cover",
                              backgroundPosition: "center",
                            }
                          : {
                              background: `linear-gradient(110deg, ${banner.gradientFrom || "#14406E"}, ${banner.gradientTo || "#06101C"})`,
                            }
                      }
                    >
                      {!banner.imageUrl && banner.mode === "image" ? (
                        <div className="flex size-full flex-col items-center justify-center gap-0.5 text-ink-3">
                          <ImagePlus className="size-3.5" />
                          <span className="text-[10px] font-medium">No image</span>
                        </div>
                      ) : null}
                      <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                        {banner.mode}
                      </span>
                    </div>

                    {/* Banner Info & Badges */}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-ink-3">#{index + 1}</span>
                        <h4 className="truncate text-sm font-bold text-ink">
                          {banner.title || "Untitled Banner"}
                        </h4>
                        {banner.enabled ? (
                          <Pill tone="success">Live</Pill>
                        ) : (
                          <Pill tone="muted">Inactive</Pill>
                        )}
                      </div>

                      {/* Meta Badges */}
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        {/* Platform Badge */}
                        <span className="inline-flex items-center gap-1 rounded-md border border-line bg-card-2 px-2 py-0.5 text-[11px] font-medium text-ink-2">
                          <Globe className="size-3 text-ink-3" />
                          <span>{targetMeta.shortLabel}</span>
                        </span>

                        {/* User Level Target Badge */}
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium",
                            isAllUsers
                              ? "border-line bg-card-2 text-ink-2"
                              : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-semibold",
                          )}
                        >
                          <span>👥</span>
                          <span>
                            {isAllUsers
                              ? "Everyone"
                              : banner.userLevels.map((l) => l.toUpperCase()).join(", ")}
                          </span>
                        </span>

                        {/* Destination Link */}
                        <span className="inline-flex items-center gap-1 rounded-md border border-line bg-card-2 px-2 py-0.5 text-[11px] text-ink-3">
                          <ExternalLink className="size-3" />
                          <span className="truncate max-w-[130px]">{banner.href || "No link"}</span>
                        </span>
                      </div>
                    </div>

                    {/* Quick Row Toolbar */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Switch
                        on={banner.enabled}
                        onToggle={() => updateBanner(banner.id, { enabled: !banner.enabled })}
                        label={banner.enabled ? "On" : "Off"}
                      />

                      <button
                        type="button"
                        className={btn("ghost", "sm")}
                        onClick={() => cloneBanner(banner.id)}
                        title="Duplicate this banner"
                      >
                        ⚡ Clone
                      </button>

                      <button
                        type="button"
                        className={btn("ghost", "sm")}
                        onClick={() => void copyBanner(banner)}
                        title="Copy banner config"
                      >
                        <Copy className="size-3.5" />
                      </button>

                      <button
                        type="button"
                        className={btn("ghost", "sm")}
                        onClick={() => moveBanner(banner.id, -1)}
                        title="Move Up"
                        disabled={index === 0}
                      >
                        <ArrowUp className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        className={btn("ghost", "sm")}
                        onClick={() => moveBanner(banner.id, 1)}
                        title="Move Down"
                        disabled={index === filteredBanners.length - 1}
                      >
                        <ArrowDown className="size-3.5" />
                      </button>

                      <button
                        type="button"
                        className={btn(isEditing ? "soft" : "primary", "sm")}
                        onClick={() => setOpenBanner(isEditing ? null : banner.id)}
                      >
                        <Pencil className="size-3.5" />
                        <span>{isEditing ? "Close" : "Edit"}</span>
                      </button>

                      <button
                        type="button"
                        className={btn("ghost", "sm", "text-danger hover:text-danger")}
                        onClick={() => {
                          if (confirm("Are you sure you want to delete this banner?")) {
                            removeBanner(banner.id);
                          }
                        }}
                        title="Delete banner"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* ── Expanded Banner Editor ───────────────────────────────── */}
                  {isEditing ? (
                    <div className="space-y-4 border-t border-line bg-card-2/30 p-4">
                      {/* STEP 1: Visual Artwork */}
                      <div className="card space-y-3 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="flex size-5 items-center justify-center rounded-full bg-brand/10 text-[11px] font-bold text-brand">
                              1
                            </span>
                            <h4 className="text-sm font-bold text-ink">
                              Banner Artwork & Style
                            </h4>
                          </div>

                          {/* Mode Toggle: Image vs Gradient */}
                          <div className="flex items-center gap-1 rounded-xl bg-card-2 p-1">
                            <button
                              type="button"
                              onClick={() => updateBanner(banner.id, { mode: "image" })}
                              className={cn(
                                "rounded-lg px-2.5 py-1 text-xs font-semibold transition",
                                banner.mode === "image"
                                  ? "bg-card text-ink shadow-soft"
                                  : "text-ink-2 hover:text-ink",
                              )}
                            >
                              Image Artwork
                            </button>
                            <button
                              type="button"
                              onClick={() => updateBanner(banner.id, { mode: "design" })}
                              className={cn(
                                "rounded-lg px-2.5 py-1 text-xs font-semibold transition",
                                banner.mode === "design"
                                  ? "bg-card text-ink shadow-soft"
                                  : "text-ink-2 hover:text-ink",
                              )}
                            >
                              Gradient Colors
                            </button>
                          </div>
                        </div>

                        {/* Image Controls */}
                        {banner.mode === "image" ? (
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <label className={btn("primary", "sm", "cursor-pointer")}>
                                <ImagePlus className="size-3.5" />
                                <span>Upload Image</span>
                                <input
                                  ref={(el) => {
                                    bannerFileRefs.current[banner.id] = el;
                                  }}
                                  type="file"
                                  accept="image/*"
                                  className="sr-only"
                                  onChange={(e) =>
                                    void onBannerImageUpload(banner.id, e.target.files?.[0] ?? null)
                                  }
                                />
                              </label>

                              <div className="flex min-w-[260px] flex-1 items-center gap-2">
                                <input
                                  className="input h-9 flex-1 text-xs"
                                  value={banner.imageUrl || ""}
                                  onChange={(e) =>
                                    updateBanner(banner.id, { imageUrl: e.target.value })
                                  }
                                  placeholder="Or paste direct image URL (https://…)…"
                                />
                              </div>

                              <span className="text-[11px] text-ink-3">
                                Recommended: <strong>1200 × 400 px</strong> (3:1 wide).
                              </span>
                            </div>

                            {/* Text Overlay Toggle */}
                            <div className="flex items-center justify-between rounded-xl border border-line bg-card-2/40 p-2.5">
                              <div>
                                <span className="text-xs font-semibold text-ink">
                                  Overlay headline & CTA over picture?
                                </span>
                                <p className="text-[11px] text-ink-3">
                                  Keep <strong>off</strong> if your picture already has text designed in it.
                                </p>
                              </div>
                              <Switch
                                on={banner.overlay ?? false}
                                onToggle={() =>
                                  updateBanner(banner.id, { overlay: !banner.overlay })
                                }
                                label={banner.overlay ? "Overlay On" : "Artwork Only"}
                              />
                            </div>
                          </div>
                        ) : (
                          /* Gradient Color Controls */
                          <div className="grid gap-3 sm:grid-cols-2">
                            <Field label="Left Gradient Color">
                              <input
                                type="color"
                                className="input h-9 w-full cursor-pointer p-1"
                                value={banner.gradientFrom || "#14406E"}
                                onChange={(e) =>
                                  updateBanner(banner.id, { gradientFrom: e.target.value })
                                }
                              />
                            </Field>
                            <Field label="Right Gradient Color">
                              <input
                                type="color"
                                className="input h-9 w-full cursor-pointer p-1"
                                value={banner.gradientTo || "#06101C"}
                                onChange={(e) =>
                                  updateBanner(banner.id, { gradientTo: e.target.value })
                                }
                              />
                            </Field>
                          </div>
                        )}

                        {/* Live Canvas Preview with Desktop / Mobile Device Toggle */}
                        <div className="pt-1 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-ink-3">
                              Canvas Preview:
                            </span>
                            <div className="flex items-center gap-1 rounded-lg bg-card-2 p-0.5 text-[11px]">
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewDevice((prev) => ({ ...prev, [banner.id]: "desktop" }))
                                }
                                className={cn(
                                  "flex items-center gap-1 rounded px-2 py-0.5 font-semibold transition",
                                  deviceMode === "desktop"
                                    ? "bg-card text-ink shadow-soft"
                                    : "text-ink-3 hover:text-ink",
                                )}
                              >
                                <Monitor className="size-3" /> Desktop
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewDevice((prev) => ({ ...prev, [banner.id]: "mobile" }))
                                }
                                className={cn(
                                  "flex items-center gap-1 rounded px-2 py-0.5 font-semibold transition",
                                  deviceMode === "mobile"
                                    ? "bg-card text-ink shadow-soft"
                                    : "text-ink-3 hover:text-ink",
                                )}
                              >
                                <Smartphone className="size-3" /> Mobile
                              </button>
                            </div>
                          </div>

                          <div
                            className={cn(
                              "mx-auto relative flex items-center overflow-hidden rounded-xl shadow-soft transition-all",
                              deviceMode === "mobile"
                                ? "max-w-[340px] h-[120px] px-3.5"
                                : "w-full h-[140px] px-6",
                            )}
                            style={
                              banner.mode === "image" && banner.imageUrl
                                ? {
                                    backgroundImage: `url(${banner.imageUrl})`,
                                    backgroundSize: "cover",
                                    backgroundPosition: "center",
                                  }
                                : {
                                    background: `linear-gradient(105deg, ${banner.gradientFrom || "#14406E"}, ${banner.gradientTo || "#06101C"})`,
                                  }
                            }
                          >
                            {/* Overlay Text Layer */}
                            {banner.mode === "design" || banner.overlay ? (
                              <>
                                <div className="absolute inset-0 bg-black/40 backdrop-blur-[0.5px]" />
                                <div className="relative z-[1] min-w-0 flex-1 pr-4">
                                  <p className="text-base font-bold leading-tight text-white drop-shadow-sm">
                                    {banner.title || "Your Headline"}
                                  </p>
                                  {banner.subtitle ? (
                                    <p className="mt-0.5 line-clamp-1 text-xs text-white/90 drop-shadow-sm">
                                      {banner.subtitle}
                                    </p>
                                  ) : null}
                                </div>
                                {banner.ctaLabel ? (
                                  <span className="relative z-[1] shrink-0 rounded-full bg-white px-3 py-1 text-xs font-bold text-ink shadow-soft">
                                    {banner.ctaLabel} →
                                  </span>
                                ) : null}
                              </>
                            ) : !banner.imageUrl ? (
                              <div className="relative z-[1] flex size-full items-center justify-center text-xs font-semibold text-white/75">
                                Upload an image above to preview it here
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      {/* STEP 2: Link Destination & Text */}
                      <div className="card space-y-3 p-3.5">
                        <div className="flex items-center gap-2">
                          <span className="flex size-5 items-center justify-center rounded-full bg-brand/10 text-[11px] font-bold text-brand">
                            2
                          </span>
                          <h4 className="text-sm font-bold text-ink">
                            Click Destination & Text
                          </h4>
                        </div>

                        <div className="space-y-1.5">
                          <Field
                            label="Destination URL"
                            hint="e.g. /events, /market, /refer or https://…"
                          >
                            <input
                              className="input h-9 w-full font-mono text-xs"
                              value={banner.href || ""}
                              onChange={(e) => updateBanner(banner.id, { href: e.target.value })}
                              placeholder="/events"
                            />
                          </Field>

                          {/* Quick Suggestion Chips */}
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <span className="text-[11px] text-ink-3">Presets:</span>
                            {QUICK_LINK_PRESETS.map((preset) => (
                              <button
                                key={preset.href}
                                type="button"
                                onClick={() => updateBanner(banner.id, { href: preset.href })}
                                className="rounded-md border border-line bg-card px-2 py-0.5 text-[11px] font-medium text-ink-2 hover:border-line-strong hover:text-ink"
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Title, Subtitle, CTA Button */}
                        <div className="grid gap-3 sm:grid-cols-3 pt-1">
                          <Field label="Banner Title">
                            <input
                              className="input h-9 w-full text-xs"
                              value={banner.title}
                              onChange={(e) => updateBanner(banner.id, { title: e.target.value })}
                              placeholder="e.g. Uniklife Mega Expo"
                            />
                          </Field>

                          <Field label="Subtitle">
                            <input
                              className="input h-9 w-full text-xs"
                              value={banner.subtitle}
                              onChange={(e) =>
                                updateBanner(banner.id, { subtitle: e.target.value })
                              }
                              placeholder="e.g. Meet verified buyers"
                            />
                          </Field>

                          <Field label="Button Text">
                            <input
                              className="input h-9 w-full text-xs"
                              value={banner.ctaLabel}
                              onChange={(e) =>
                                updateBanner(banner.id, { ctaLabel: e.target.value })
                              }
                              placeholder="e.g. Explore Now"
                            />
                          </Field>
                        </div>
                      </div>

                      {/* STEP 3: Publishing Platform (Per-Banner Target) */}
                      <div className="card space-y-3 p-3.5">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="flex size-5 items-center justify-center rounded-full bg-brand/10 text-[11px] font-bold text-brand">
                              3
                            </span>
                            <h4 className="text-sm font-bold text-ink">
                              Publishing Platform
                            </h4>
                          </div>
                          <span className="text-xs font-semibold text-brand">
                            Per-banner setting
                          </span>
                        </div>

                        <p className="text-xs text-ink-3">
                          Choose where this specific banner will appear:
                        </p>

                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                          {(
                            [
                              {
                                id: "all",
                                icon: "🌍",
                                title: "All Platforms",
                                desc: "Web, Mobile Web & App",
                              },
                              {
                                id: "web",
                                icon: "💻",
                                title: "Desktop Web Only",
                                desc: "Desktops (≥ 640px)",
                              },
                              {
                                id: "mobile_web",
                                icon: "📱",
                                title: "Mobile Web Only",
                                desc: "Phone browsers (< 640px)",
                              },
                              {
                                id: "web_and_mobile_web",
                                icon: "🌐",
                                title: "Both Web & Mobile",
                                desc: "All web browsers",
                              },
                              {
                                id: "only_app",
                                icon: "📲",
                                title: "Only in App",
                                desc: "Native Mobile App",
                              },
                            ] as {
                              id: PublishTarget;
                              icon: string;
                              title: string;
                              desc: string;
                            }[]
                          ).map((opt) => {
                            const isSelected = (banner.publishTarget || "all") === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => updateBanner(banner.id, { publishTarget: opt.id })}
                                className={cn(
                                  "flex flex-col items-start gap-0.5 rounded-xl border p-2.5 text-left transition",
                                  isSelected
                                    ? "border-brand bg-brand/[0.05] shadow-soft ring-1 ring-brand"
                                    : "border-line bg-card hover:border-line-strong hover:bg-card-2/40",
                                )}
                              >
                                <div className="flex w-full items-center justify-between">
                                  <span className="text-base">{opt.icon}</span>
                                  {isSelected ? (
                                    <span className="flex size-4 items-center justify-center rounded-full bg-brand text-[10px] text-white">
                                      ✓
                                    </span>
                                  ) : null}
                                </div>
                                <span className="text-xs font-bold text-ink">
                                  {opt.title}
                                </span>
                                <span className="text-[11px] text-ink-3">
                                  {opt.desc}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* STEP 4: Target Audience / User Level */}
                      <div className="card space-y-3 p-3.5">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="flex size-5 items-center justify-center rounded-full bg-brand/10 text-[11px] font-bold text-brand">
                              4
                            </span>
                            <h4 className="text-sm font-bold text-ink">
                              Target Audience / User Level
                            </h4>
                          </div>
                          <span className="text-xs text-ink-3">
                            Who can see this banner
                          </span>
                        </div>

                        {/* Audience Type Selection */}
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => updateBanner(banner.id, { userLevels: ["all"] })}
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition",
                              isAllUsers
                                ? "border-brand bg-brand/[0.05] text-brand ring-1 ring-brand"
                                : "border-line bg-card text-ink-2 hover:border-line-strong hover:text-ink",
                            )}
                          >
                            <span>👥 Everyone</span>
                            <span className="text-[11px] font-normal text-ink-3">
                              (All visitors & members)
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              if (isAllUsers) {
                                updateBanner(banner.id, { userLevels: ["ubm", "boss"] });
                              }
                            }}
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition",
                              !isAllUsers
                                ? "border-brand bg-brand/[0.05] text-brand ring-1 ring-brand"
                                : "border-line bg-card text-ink-2 hover:border-line-strong hover:text-ink",
                            )}
                          >
                            <span>🎯 Specific Member Tiers</span>
                            <span className="text-[11px] font-normal text-ink-3">
                              (UBM, BOSS, MSGB, SIP, VKM)
                            </span>
                          </button>
                        </div>

                        {/* Tier Chips */}
                        {!isAllUsers ? (
                          <div className="space-y-2 rounded-xl border border-line bg-card-2/40 p-3">
                            <span className="text-xs font-semibold text-ink-2">
                              Select member tiers to target:
                            </span>
                            <div className="flex flex-wrap gap-2">
                              {USER_LEVEL_TARGETS.filter((t) => t.key !== "all").map((tier) => {
                                const active = banner.userLevels?.includes(tier.key);
                                return (
                                  <button
                                    key={tier.key}
                                    type="button"
                                    onClick={() => {
                                      const current = (banner.userLevels || []).filter(
                                        (l) => l !== "all",
                                      );
                                      const next = active
                                        ? current.filter((l) => l !== tier.key)
                                        : [...current, tier.key];
                                      updateBanner(banner.id, {
                                        userLevels: next.length > 0 ? next : ["all"],
                                      });
                                    }}
                                    className={cn(
                                      "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition shadow-soft",
                                      active
                                        ? "border-transparent text-white ring-1 ring-offset-1 ring-offset-card ring-brand"
                                        : "border-line bg-card text-ink-2 hover:border-line-strong hover:text-ink",
                                    )}
                                    style={active ? { backgroundColor: tier.color } : undefined}
                                  >
                                    <span>{tier.code}</span>
                                    <span className="text-[10px] font-medium opacity-90">
                                      ({tier.label})
                                    </span>
                                    <span>{active ? "✓" : "+"}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ) : null}
                      </div>

                      {/* STEP 5: Page Placements */}
                      <div className="card space-y-2.5 p-3.5">
                        <div className="flex items-center gap-2">
                          <span className="flex size-5 items-center justify-center rounded-full bg-brand/10 text-[11px] font-bold text-brand">
                            5
                          </span>
                          <h4 className="text-sm font-bold text-ink">Page Placements</h4>
                        </div>
                        <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-ink-2">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={banner.placements.home}
                              onChange={() =>
                                updateBanner(banner.id, {
                                  placements: {
                                    ...banner.placements,
                                    home: !banner.placements.home,
                                  },
                                })
                              }
                              className="size-4 rounded text-brand"
                            />
                            <span>Home Feed</span>
                          </label>

                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={banner.placements.events}
                              onChange={() =>
                                updateBanner(banner.id, {
                                  placements: {
                                    ...banner.placements,
                                    events: !banner.placements.events,
                                  },
                                })
                              }
                              className="size-4 rounded text-brand"
                            />
                            <span>Events Page</span>
                          </label>
                        </div>
                      </div>

                      {/* Footer Actions */}
                      <div className="flex items-center justify-between border-t border-line pt-3">
                        <button
                          type="button"
                          className={btn("ghost", "sm", "text-danger hover:text-danger")}
                          onClick={() => {
                            if (confirm("Delete this banner?")) removeBanner(banner.id);
                          }}
                        >
                          <Trash2 className="size-3.5" />
                          <span>Delete Banner</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setOpenBanner(null)}
                          className={btn("primary", "sm")}
                        >
                          <Check className="size-3.5" />
                          <span>Done Editing</span>
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ───────────────────────────────────────────────────────────────────────
          TAB 2: DISCOVER SLIDING CARDS (Discover Rail)
      ─────────────────────────────────────────────────────────────────────── */}
      {activeTab === "cards" && (
        <section className="space-y-3.5">
          <div className="card flex flex-wrap items-center justify-between gap-3 p-3.5">
            <div>
              <h3 className="text-sm font-bold text-ink">Discover Sliding Cards</h3>
              <p className="text-xs text-ink-3">
                Continuous cards in the home feed rail. Configure platform and user level targeting per card.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {cardClipboard ? (
                <button
                  type="button"
                  onClick={pasteCard}
                  className={btn("soft", "sm")}
                >
                  <Copy className="size-3.5 text-ink-3" />
                  <span>Paste Card</span>
                </button>
              ) : null}

              <Switch
                on={promo.enabled}
                onToggle={() => updateFeedPromo({ enabled: !promo.enabled })}
                label={promo.enabled ? "Rail On" : "Rail Off"}
              />

              <button type="button" className={btn("primary", "sm")} onClick={addCard}>
                <Plus className="size-3.5" />
                <span>Add Card</span>
              </button>
            </div>
          </div>

          <div className={cn("space-y-3", !promo.enabled && "opacity-60")}>
            {sortedCards.map((card, i) => {
              const open = openCard === card.id;
              const targetMeta =
                PUBLISH_TARGET_META[card.publishTarget || "all"] || PUBLISH_TARGET_META.all;
              const isAllUsers =
                !card.userLevels || card.userLevels.length === 0 || card.userLevels.includes("all");

              return (
                <div
                  key={card.id}
                  className={cn(
                    "card overflow-hidden transition-all duration-150",
                    open && "border-line-strong ring-1 ring-line-strong",
                    !card.enabled && "opacity-60",
                  )}
                >
                  {/* Card Header Row */}
                  <div className="flex flex-wrap items-center gap-3 p-3">
                    <div
                      className="h-14 w-24 shrink-0 overflow-hidden rounded-lg border border-line bg-card-2 shadow-soft"
                      style={
                        card.imageUrl
                          ? { background: `url(${card.imageUrl}) center/cover` }
                          : { background: `linear-gradient(135deg, ${card.accent}, #111)` }
                      }
                    />

                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="truncate text-sm font-bold text-ink">
                        {card.title || "Untitled Card"}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="rounded-md border border-line bg-card-2 px-2 py-0.5 text-[11px] font-medium text-ink-2">
                          <Globe className="size-3 text-ink-3" />
                          <span>{targetMeta.shortLabel}</span>
                        </span>
                        <span className="rounded-md border border-line bg-card-2 px-2 py-0.5 text-[11px] font-medium text-ink-2">
                          <span>👥</span>
                          <span>
                            {isAllUsers
                              ? "Everyone"
                              : card.userLevels?.map((l) => l.toUpperCase()).join(", ")}
                          </span>
                        </span>
                        <span className="text-[11px] text-ink-3 truncate max-w-[140px]">
                          {card.href || "—"}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Switch
                        on={card.enabled}
                        onToggle={() => updateCard(card.id, { enabled: !card.enabled })}
                        label={`Card ${i + 1}`}
                      />

                      <button
                        type="button"
                        className={btn("ghost", "sm")}
                        onClick={() => cloneCard(card.id)}
                        title="Duplicate this card"
                      >
                        ⚡ Clone
                      </button>

                      <button
                        type="button"
                        className={btn("ghost", "sm")}
                        onClick={() => void copyCard(card)}
                        title="Copy card"
                      >
                        <Copy className="size-3.5" />
                      </button>

                      <button
                        type="button"
                        className={btn("ghost", "sm")}
                        onClick={() => moveCard(card.id, -1)}
                        title="Move up"
                        disabled={i === 0}
                      >
                        <ArrowUp className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        className={btn("ghost", "sm")}
                        onClick={() => moveCard(card.id, 1)}
                        title="Move down"
                        disabled={i === sortedCards.length - 1}
                      >
                        <ArrowDown className="size-3.5" />
                      </button>

                      <button
                        type="button"
                        className={btn(open ? "soft" : "primary", "sm")}
                        onClick={() => setOpenCard(open ? null : card.id)}
                      >
                        <Pencil className="size-3.5" />
                        <span>{open ? "Close" : "Edit"}</span>
                      </button>

                      <button
                        type="button"
                        className={btn("ghost", "sm", "text-danger hover:text-danger")}
                        onClick={() => removeCard(card.id)}
                        title="Delete card"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Card Editor Drawer */}
                  {open ? (
                    <div className="space-y-3.5 border-t border-line bg-card-2/30 p-4">
                      {/* Platform and User Level Targeting for Card */}
                      <div className="grid gap-3 sm:grid-cols-2 card p-3">
                        <Field label="Publishing Platform">
                          <select
                            className="input h-9 w-full text-xs"
                            value={card.publishTarget || "all"}
                            onChange={(e) =>
                              updateCard(card.id, {
                                publishTarget: e.target.value as PublishTarget,
                              })
                            }
                          >
                            {(Object.keys(PUBLISH_TARGET_META) as PublishTarget[]).map((t) => (
                              <option key={t} value={t}>
                                {PUBLISH_TARGET_META[t].label}
                              </option>
                            ))}
                          </select>
                        </Field>

                        <Field label="Target User Level">
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            <button
                              type="button"
                              onClick={() => updateCard(card.id, { userLevels: ["all"] })}
                              className={cn(
                                "rounded-lg border px-2.5 py-1 text-xs font-semibold transition",
                                isAllUsers
                                  ? "border-brand bg-brand/[0.05] text-brand ring-1 ring-brand"
                                  : "border-line bg-card text-ink-2 hover:border-line-strong hover:text-ink",
                              )}
                            >
                              Everyone
                            </button>
                            {USER_LEVEL_TARGETS.filter((t) => t.key !== "all").map((tier) => {
                              const active = card.userLevels?.includes(tier.key);
                              return (
                                <button
                                  key={tier.key}
                                  type="button"
                                  onClick={() => {
                                    const curr = (card.userLevels || []).filter((l) => l !== "all");
                                    const next = active
                                      ? curr.filter((l) => l !== tier.key)
                                      : [...curr, tier.key];
                                    updateCard(card.id, {
                                      userLevels: next.length > 0 ? next : ["all"],
                                    });
                                  }}
                                  className={cn(
                                    "rounded-lg border px-2.5 py-1 text-xs font-bold transition shadow-soft",
                                    active
                                      ? "border-transparent text-white ring-1 ring-brand"
                                      : "border-line bg-card text-ink-2 hover:border-line-strong hover:text-ink",
                                  )}
                                  style={active ? { backgroundColor: tier.color } : undefined}
                                >
                                  {tier.code} {active ? "✓" : "+"}
                                </button>
                              );
                            })}
                          </div>
                        </Field>
                      </div>

                      {/* Image & Text Fields */}
                      <div className="grid gap-3 lg:grid-cols-[150px_1fr] card p-3">
                        <Field
                          label="Picture"
                          hint={`${SHOWCASE_CARD.artW} × ${SHOWCASE_CARD.artH} px`}
                        >
                          <button
                            type="button"
                            onClick={() => fileRefs.current[card.id]?.click()}
                            className="relative flex aspect-[5/3] w-full items-center justify-center overflow-hidden rounded-xl border border-dashed border-line bg-card-2 transition hover:border-line-strong"
                            style={
                              card.imageUrl
                                ? {
                                    backgroundImage: `url(${card.imageUrl})`,
                                    backgroundSize: "cover",
                                    backgroundPosition: "center",
                                  }
                                : undefined
                            }
                          >
                            {!card.imageUrl ? (
                              <span className="flex flex-col items-center gap-1 text-[11px] font-medium text-ink-3">
                                <ImagePlus className="size-4" />
                                Upload
                              </span>
                            ) : null}
                          </button>
                          <input
                            ref={(el) => {
                              fileRefs.current[card.id] = el;
                            }}
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              void onCardImage(card.id, e.target.files?.[0] ?? null);
                              e.target.value = "";
                            }}
                          />
                          {card.imageUrl ? (
                            <button
                              type="button"
                              className={btn("ghost", "sm", "mt-1 w-full text-danger hover:text-danger")}
                              onClick={() => updateCard(card.id, { imageUrl: "" })}
                            >
                              Remove picture
                            </button>
                          ) : null}
                        </Field>

                        <div className="grid gap-2.5 sm:grid-cols-2">
                          <Field label="Title">
                            <input
                              className="input h-9 w-full text-xs"
                              value={card.title}
                              onChange={(e) => updateCard(card.id, { title: e.target.value })}
                            />
                          </Field>
                          <Field label="Subtitle">
                            <input
                              className="input h-9 w-full text-xs"
                              value={card.subtitle}
                              onChange={(e) => updateCard(card.id, { subtitle: e.target.value })}
                            />
                          </Field>
                          <Field label="Opens page URL" hint="e.g. /events">
                            <input
                              className="input h-9 w-full font-mono text-xs"
                              value={card.href}
                              onChange={(e) => updateCard(card.id, { href: e.target.value })}
                            />
                          </Field>
                          <Field label="CTA Button on back">
                            <input
                              className="input h-9 w-full text-xs"
                              value={card.ctaLabel}
                              onChange={(e) => updateCard(card.id, { ctaLabel: e.target.value })}
                            />
                          </Field>
                        </div>
                      </div>

                      {/* Card Overlay and Back Text */}
                      <div className="card space-y-3 p-3">
                        <label className="flex items-center gap-2 text-xs font-semibold text-ink-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={card.overlay !== false}
                            onChange={() =>
                              updateCard(card.id, { overlay: card.overlay === false })
                            }
                            className="size-4 rounded text-brand"
                          />
                          <span>Show title on the picture (uncheck for pure picture only)</span>
                        </label>

                        <Field label="Text on back of card (revealed on flip / tap)">
                          <textarea
                            className="input min-h-[64px] w-full resize-y text-xs"
                            value={card.backText}
                            onChange={(e) => updateCard(card.id, { backText: e.target.value })}
                            placeholder="Detailed description shown when card is flipped…"
                          />
                        </Field>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ───────────────────────────────────────────────────────────────────────
          TAB 3: GLOBAL SETTINGS
      ─────────────────────────────────────────────────────────────────────── */}
      {activeTab === "settings" && (
        <section className="space-y-4 max-w-2xl">
          <div className="card space-y-4 p-4">
            <h3 className="text-sm font-bold text-ink">Global Feed Promo Controls</h3>

            {/* Autoplay Speed */}
            <div className="space-y-1.5">
              <Field label="Carousel Auto-Slide Speed">
                <input
                  type="range"
                  min={0}
                  max={9000}
                  step={400}
                  value={promo.autoplayMs}
                  onChange={(e) => updateFeedPromo({ autoplayMs: Number(e.target.value) })}
                  className="w-full cursor-pointer accent-brand"
                />
              </Field>
              <div className="flex justify-between text-[11px] text-ink-3">
                <span>{promo.autoplayMs === 0 ? "⏸️ Auto-slide Off" : `Every ${(promo.autoplayMs / 1000).toFixed(1)}s`}</span>
                <span>Fast (2s) ← → Slow (9s)</span>
              </div>
            </div>

            {/* Auto Flip */}
            <div className="border-t border-line pt-3">
              <label className="flex items-center gap-2 text-xs font-semibold text-ink-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={promo.autoFlip}
                  onChange={() => updateFeedPromo({ autoFlip: !promo.autoFlip })}
                  className="size-4 rounded text-brand"
                />
                <span>Teach flip gesture (briefly flips the first card on page load)</span>
              </label>
            </div>

            {/* Surface Toggles */}
            <div className="border-t border-line pt-3 space-y-2">
              <span className="text-xs font-semibold text-ink-2">Global Surface Visibility</span>
              <div className="grid gap-2 sm:grid-cols-3">
                {(["desktop", "mobileWeb", "mobileApp"] as FeedSurface[]).map((surface) => {
                  const meta = SURFACE_META[surface];
                  const on = surfaces[surface];
                  return (
                    <button
                      key={surface}
                      type="button"
                      onClick={() => toggleSurface(surface)}
                      className={cn(
                        "flex items-center justify-between rounded-xl border p-2.5 text-left transition",
                        on ? "border-brand bg-brand/[0.04] text-brand" : "border-line bg-card text-ink-3 opacity-60",
                      )}
                    >
                      <span className="text-xs font-semibold">{meta.label}</span>
                      <span className="text-xs">{on ? "✓" : "✗"}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Bottom Save / Publish Bar */}
      <div className="flex items-center justify-between border-t border-line pt-3.5">
        <span className="text-xs text-ink-3">
          Edits are held in memory until you click &ldquo;Publish Changes&rdquo;.
        </span>
        {publishBar}
      </div>
    </div>
  );
}
