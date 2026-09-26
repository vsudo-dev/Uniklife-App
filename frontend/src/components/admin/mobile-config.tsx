"use client";

import { useMemo, useRef, useState } from "react";
import type { LucideIcon } from "@/components/ui/icons";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CloudUpload,
  Eye,
  GalleryHorizontal,
  ImagePlus,
  Images,
  Layers,
  MonitorSmartphone,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings2,
  Smartphone,
  Sparkles,
  Store,
  ToggleLeft,
  Trash2,
  Users,
  Upload,
  Wrench,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs } from "@/components/ui/tabs";
import {
  publishMobileConfig,
  resetMobileConfig,
  setMobileConfig,
  toast,
  updateMobileConfig,
  useStore,
} from "@/lib/store";
import {
  type MobileConfig,
  type MobileFeatures,
  type MobileGalleryItem,
  type MobileHeroSlide,
  type MobileScreens,
  uidMobile,
} from "@/lib/mobile-config";
import { uploadCmsImage } from "@/lib/cms";
import { cn } from "@/lib/utils";
import { Kpi, Panel, Pill, SectionHead } from "./widgets";

/* ----------------------------- helpers ---------------------------------- */

/** Upload a branding/gallery asset to Cloudflare R2 (via the storage gateway)
    and return its public URL. R2-only: no base64/data-URL persistence — those
    bloated the config row and never reached object storage. Returns "" and
    toasts on failure so the caller leaves the field unchanged. */
async function uploadBrandingAsset(file: File): Promise<string> {
  const { url, error } = await uploadCmsImage(file);
  if (error || !url) {
    toast(error || "Upload failed — try again", "danger");
    return "";
  }
  return url;
}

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

function FeatureToggle({
  label,
  desc,
  on,
  onToggle,
  icon: Icon,
}: {
  label: string;
  desc: string;
  on: boolean;
  onToggle: () => void;
  icon: LucideIcon;
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-line bg-card p-3.5">
      <span className={cn("mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl", on ? "bg-brand/10 text-brand" : "bg-card-2 text-ink-3")}>
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-bold">{label}</p>
        <p className="text-[11px] text-ink-3">{desc}</p>
      </div>
      <Switch on={on} onToggle={onToggle} label={label} />
    </div>
  );
}

function AssetTile({
  title,
  subtitle,
  url,
  color,
  onUrl,
  onFile,
  onClear,
}: {
  title: string;
  subtitle: string;
  url: string;
  color?: string;
  onUrl: (v: string) => void;
  onFile: (file: File) => void;
  onClear: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="card space-y-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[13px] font-bold">{title}</p>
          <p className="text-[11px] text-ink-3">{subtitle}</p>
        </div>
        {url ? <Pill tone="success">Set</Pill> : <Pill tone="muted">Empty</Pill>}
      </div>
      <div
        className="relative flex h-28 items-center justify-center overflow-hidden rounded-xl border border-dashed border-line bg-card-2"
        style={color && !url ? { background: `linear-gradient(135deg, ${color}, ${color}99)` } : undefined}
      >
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={title} className="h-full w-full object-cover" />
        ) : (
          <div className="flex flex-col items-center gap-1 text-ink-3">
            <ImagePlus className="size-6" />
            <span className="text-[10px] font-semibold">No asset</span>
          </div>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          onFile(f);
          e.target.value = "";
        }}
      />
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn("soft", "sm")} onClick={() => inputRef.current?.click()}>
          <Upload className="size-3.5" /> Upload
        </button>
        {url ? (
          <button type="button" className={btn("ghost", "sm")} onClick={onClear}>
            <Trash2 className="size-3.5" /> Clear
          </button>
        ) : null}
      </div>
      <input
        className="input h-9 w-full font-mono text-[11px]"
        placeholder="https://… (R2 URL)"
        value={url}
        onChange={(e) => onUrl(e.target.value)}
      />
    </div>
  );
}

/* ----------------------------- main screen ------------------------------ */

export function MobileConfigSection() {
  const cfg = useStore((s) => s.mobileConfig);
  const [publishing, setPublishing] = useState(false);
  const [previewSlide, setPreviewSlide] = useState(0);

  const enabledSlides = useMemo(
    () => [...cfg.heroSlides].filter((s) => s.enabled).sort((a, b) => a.order - b.order),
    [cfg.heroSlides],
  );
  const activeCount = useMemo(() => Object.values(cfg.features).filter(Boolean).length, [cfg.features]);
  const screenCount = useMemo(() => Object.values(cfg.screens).filter(Boolean).length, [cfg.screens]);
  const assetCount = useMemo(
    () =>
      [cfg.branding.iconUrl, cfg.branding.splashUrl, ...cfg.gallery.map((g) => g.url)].filter(Boolean).length,
    [cfg],
  );

  async function onPublish() {
    setPublishing(true);
    await publishMobileConfig();
    setPublishing(false);
  }

  function patchBranding(partial: Partial<MobileConfig["branding"]>) {
    updateMobileConfig({ branding: { ...cfg.branding, ...partial } });
  }

  function patchFeature(key: keyof MobileFeatures) {
    updateMobileConfig({ features: { ...cfg.features, [key]: !cfg.features[key] } });
  }

  function patchScreen(key: keyof MobileScreens) {
    updateMobileConfig({ screens: { ...cfg.screens, [key]: !cfg.screens[key] } });
  }

  function updateSlide(id: string, patch: Partial<MobileHeroSlide>) {
    setMobileConfig({
      ...cfg,
      heroSlides: cfg.heroSlides.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  }

  function moveSlide(id: string, dir: -1 | 1) {
    const sorted = [...cfg.heroSlides].sort((a, b) => a.order - b.order);
    const i = sorted.findIndex((s) => s.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= sorted.length) return;
    const a = sorted[i];
    const b = sorted[j];
    setMobileConfig({
      ...cfg,
      heroSlides: cfg.heroSlides.map((s) => {
        if (s.id === a.id) return { ...s, order: b.order };
        if (s.id === b.id) return { ...s, order: a.order };
        return s;
      }),
    });
  }

  function addSlide() {
    const maxOrder = cfg.heroSlides.reduce((m, s) => Math.max(m, s.order), -1);
    const slide: MobileHeroSlide = {
      id: uidMobile("hs"),
      title: "New slide",
      subtitle: "Describe the moment for mobile users.",
      imageUrl: "",
      ctaLabel: "Learn more",
      ctaTab: "home",
      enabled: true,
      order: maxOrder + 1,
      accent: "#2563EB",
    };
    setMobileConfig({ ...cfg, heroSlides: [...cfg.heroSlides, slide] });
  }

  function removeSlide(id: string) {
    if (cfg.heroSlides.length <= 1) {
      toast("Keep at least one hero slide", "danger");
      return;
    }
    setMobileConfig({ ...cfg, heroSlides: cfg.heroSlides.filter((s) => s.id !== id) });
  }

  function updateGallery(id: string, patch: Partial<MobileGalleryItem>) {
    setMobileConfig({
      ...cfg,
      gallery: cfg.gallery.map((g) => (g.id === id ? { ...g, ...patch } : g)),
    });
  }

  function addGalleryItem() {
    const item: MobileGalleryItem = {
      id: uidMobile("g"),
      label: "New asset",
      url: "",
      kind: "image",
      enabled: true,
    };
    setMobileConfig({ ...cfg, gallery: [...cfg.gallery, item] });
  }

  function removeGallery(id: string) {
    setMobileConfig({ ...cfg, gallery: cfg.gallery.filter((g) => g.id !== id) });
  }

  return (
    <div className="space-y-4">
      <SectionHead
        title="Mobile app"
        sub="Hybrid remote config — branding, icons, hero slideshow, gallery & feature toggles for the Expo client"
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn("ghost", "sm")} onClick={() => resetMobileConfig()}>
              <RotateCcw className="size-3.5" /> Reset
            </button>
            <button type="button" className={btn("primary", "sm")} disabled={publishing} onClick={() => void onPublish()}>
              {publishing ? <RefreshCw className="size-3.5 animate-spin" /> : <CloudUpload className="size-3.5" />}
              Publish to app
            </button>
          </div>
        }
      />

      {/* status strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Config version" value={`v${cfg.version}`} icon={Layers} tone="brand" />
        <Kpi label="Features on" value={`${activeCount}/${Object.keys(cfg.features).length}`} icon={ToggleLeft} tone="success" />
        <Kpi label="Tabs enabled" value={`${screenCount}/5`} icon={Smartphone} tone="info" />
        <Kpi label="Assets set" value={String(assetCount)} icon={Images} tone="ai" />
      </div>

      <div className={cn("card flex flex-wrap items-center gap-3 border p-4", cfg.publishedAt ? "border-success/30 bg-success/5" : "border-warning/30 bg-warning/5")}>
        <span className={cn("flex size-10 items-center justify-center rounded-xl", cfg.publishedAt ? "bg-success/10 text-success" : "bg-warning/10 text-warning")}>
          <MonitorSmartphone className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-[13px] font-bold">
            Device sync
            <Pill tone={cfg.publishedAt ? "success" : "warning"}>{cfg.publishedAt ? "Published" : "Draft only"}</Pill>
          </p>
          <p className="text-[11px] text-ink-3">
            {cfg.publishedAt
              ? `Last publish ${new Date(cfg.publishedAt).toLocaleString()} · Expo pulls system_settings.mobile_app`
              : "Edits are draft in this browser until you Publish to app."}
          </p>
        </div>
        {cfg.maintenanceMode ? <Pill tone="danger">Maintenance ON</Pill> : null}
        {cfg.forceUpdate ? <Pill tone="warning">Force update</Pill> : null}
      </div>

      <Tabs
        urlKey="tab"
        items={[
          {
            id: "branding",
            label: "Branding & icons",
            content: (
              <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
                <div className="space-y-4">
                  <Panel title="Identity" sub="What users see on splash, login and headers">
                    {/* Kept, not removed: the Expo app reads mobile_app.branding
                        (mobile/lib/mobile-config.ts, mobile/lib/color.ts) and has no
                        fallback to the web Branding settings. */}
                    <p className="mb-3 rounded-lg bg-card-2 px-3 py-2 text-[11px] text-ink-3">
                      Mirrors Branding — the app reads these fields directly, so keep the colours
                      in step with Platform &amp; Settings → Branding.
                    </p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="App name">
                        <input className="input h-10 w-full" value={cfg.branding.appName} onChange={(e) => patchBranding({ appName: e.target.value })} />
                      </Field>
                      <Field label="Logo letter">
                        <input className="input h-10 w-full" maxLength={2} value={cfg.branding.logoLetter} onChange={(e) => patchBranding({ logoLetter: e.target.value.slice(0, 2) })} />
                      </Field>
                      <Field label="Tagline" hint="Login & empty states">
                        <input className="input h-10 w-full sm:col-span-2" value={cfg.branding.tagline} onChange={(e) => patchBranding({ tagline: e.target.value })} />
                      </Field>
                      <Field label="Primary color">
                        <div className="flex gap-2">
                          <input type="color" className="h-10 w-12 cursor-pointer rounded-lg border border-line bg-transparent p-1" value={cfg.branding.primaryColor} onChange={(e) => patchBranding({ primaryColor: e.target.value })} />
                          <input className="input h-10 flex-1 font-mono text-[12px]" value={cfg.branding.primaryColor} onChange={(e) => patchBranding({ primaryColor: e.target.value })} />
                        </div>
                      </Field>
                      <Field label="Secondary / AI color">
                        <div className="flex gap-2">
                          <input type="color" className="h-10 w-12 cursor-pointer rounded-lg border border-line bg-transparent p-1" value={cfg.branding.secondaryColor} onChange={(e) => patchBranding({ secondaryColor: e.target.value })} />
                          <input className="input h-10 flex-1 font-mono text-[12px]" value={cfg.branding.secondaryColor} onChange={(e) => patchBranding({ secondaryColor: e.target.value })} />
                        </div>
                      </Field>
                      <Field label="Android adaptive icon BG">
                        <div className="flex gap-2">
                          <input type="color" className="h-10 w-12 cursor-pointer rounded-lg border border-line bg-transparent p-1" value={cfg.branding.adaptiveIconBg} onChange={(e) => patchBranding({ adaptiveIconBg: e.target.value })} />
                          <input className="input h-10 flex-1 font-mono text-[12px]" value={cfg.branding.adaptiveIconBg} onChange={(e) => patchBranding({ adaptiveIconBg: e.target.value })} />
                        </div>
                      </Field>
                    </div>
                  </Panel>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <AssetTile
                      title="App icon"
                      subtitle="Home screen · 1024 recommended"
                      url={cfg.branding.iconUrl}
                      color={cfg.branding.primaryColor}
                      onUrl={(v) => patchBranding({ iconUrl: v })}
                      onFile={async (f) => {
                        const url = await uploadBrandingAsset(f);
                        if (url) patchBranding({ iconUrl: url });
                      }}
                      onClear={() => patchBranding({ iconUrl: "" })}
                    />
                    <AssetTile
                      title="Splash image"
                      subtitle="Boot screen artwork"
                      url={cfg.branding.splashUrl}
                      color={cfg.branding.secondaryColor}
                      onUrl={(v) => patchBranding({ splashUrl: v })}
                      onFile={async (f) => {
                        const url = await uploadBrandingAsset(f);
                        if (url) patchBranding({ splashUrl: url });
                      }}
                      onClear={() => patchBranding({ splashUrl: "" })}
                    />
                  </div>
                </div>

                {/* phone preview */}
                <Panel title="Live preview" sub="How branding reads on device" className="h-fit">
                  <div className="mx-auto w-[240px] rounded-[2rem] border border-line bg-zinc-950 p-3 shadow-lift">
                    <div className="overflow-hidden rounded-[1.4rem] border border-white/5 bg-[#09090B]">
                      <div
                        className="flex h-40 flex-col items-center justify-center gap-2"
                        style={{
                          background: `radial-gradient(circle at 30% 20%, ${cfg.branding.primaryColor}55, transparent 55%), radial-gradient(circle at 80% 70%, ${cfg.branding.secondaryColor}44, transparent 50%), #09090B`,
                        }}
                      >
                        <div
                          className="flex size-14 items-center justify-center rounded-2xl text-xl font-black text-white shadow-lg"
                          style={{ background: `linear-gradient(135deg, ${cfg.branding.primaryColor}, ${cfg.branding.secondaryColor})` }}
                        >
                          {cfg.branding.iconUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={cfg.branding.iconUrl} alt="" className="size-full rounded-2xl object-cover" />
                          ) : (
                            cfg.branding.logoLetter
                          )}
                        </div>
                        <p className="text-sm font-extrabold text-white">{cfg.branding.appName}</p>
                        <p className="px-4 text-center text-[10px] text-zinc-400">{cfg.branding.tagline}</p>
                      </div>
                      <div className="space-y-2 p-3">
                        <div className="h-2 w-1/3 rounded bg-white/10" />
                        <div className="h-16 rounded-xl border border-white/5 bg-white/5" />
                        <div className="h-16 rounded-xl border border-white/5 bg-white/5" />
                        <div className="mt-2 flex justify-between px-2">
                          {(["Home", "Explore", "Messages", "You"] as const).map((t) => (
                            <span key={t} className="text-[9px] font-semibold text-zinc-500">{t}</span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                  <p className="mt-3 text-center text-[10px] text-ink-3">
                    Icon change here updates remote config · store binaries still ship via EAS/`app.json`
                  </p>
                </Panel>
              </div>
            ),
          },
          {
            id: "hero",
            label: "Hero slideshow",
            badge: enabledSlides.length,
            content: (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold">Home hero carousel</p>
                    <p className="text-[11px] text-ink-3">Shown on Feed when the feature toggle is on</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2 text-[12px]">
                      <span className="text-ink-3">Enabled</span>
                      <Switch
                        on={cfg.features.heroSlideshow}
                        onToggle={() => patchFeature("heroSlideshow")}
                        label="Hero slideshow"
                      />
                    </div>
                    <div className="flex items-center gap-2 text-[12px]">
                      <span className="text-ink-3">Dots</span>
                      <Switch
                        on={cfg.heroShowDots}
                        onToggle={() => updateMobileConfig({ heroShowDots: !cfg.heroShowDots })}
                        label="Show dots"
                      />
                    </div>
                    <Field label={`Autoplay ${cfg.heroAutoplayMs}ms`}>
                      <input
                        type="range"
                        min={2500}
                        max={9000}
                        step={500}
                        value={cfg.heroAutoplayMs}
                        onChange={(e) => updateMobileConfig({ heroAutoplayMs: Number(e.target.value) })}
                        className="w-40"
                      />
                    </Field>
                    <button type="button" className={btn("primary", "sm")} onClick={addSlide}>
                      <Plus className="size-3.5" /> Add slide
                    </button>
                  </div>
                </div>

                {/* mini carousel preview */}
                {enabledSlides.length > 0 && (
                  <div className="card overflow-hidden p-0">
                    <div
                      className="relative flex min-h-[140px] flex-col justify-end p-5 text-white"
                      style={{
                        background: enabledSlides[previewSlide % enabledSlides.length]?.imageUrl
                          ? `linear-gradient(to top, rgba(9,9,11,.85), rgba(9,9,11,.2)), url(${enabledSlides[previewSlide % enabledSlides.length].imageUrl}) center/cover`
                          : `linear-gradient(135deg, ${enabledSlides[previewSlide % enabledSlides.length]?.accent ?? "#2563EB"}, ${cfg.branding.secondaryColor})`,
                      }}
                    >
                      <p className="text-lg font-extrabold">{enabledSlides[previewSlide % enabledSlides.length]?.title}</p>
                      <p className="mt-1 max-w-lg text-[12px] text-white/80">{enabledSlides[previewSlide % enabledSlides.length]?.subtitle}</p>
                      <span className="mt-3 inline-flex w-fit rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold backdrop-blur">
                        {enabledSlides[previewSlide % enabledSlides.length]?.ctaLabel}
                      </span>
                      <div className="absolute right-4 top-4 flex gap-1">
                        {enabledSlides.map((s, i) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => setPreviewSlide(i)}
                            className={cn("size-2 rounded-full", i === previewSlide % enabledSlides.length ? "bg-white" : "bg-white/40")}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  {[...cfg.heroSlides]
                    .sort((a, b) => a.order - b.order)
                    .map((slide) => (
                      <div key={slide.id} className={cn("card p-4", !slide.enabled && "opacity-60")}>
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <GalleryHorizontal className="size-4 text-brand" />
                            <span className="text-[13px] font-bold">Slide · order {slide.order}</span>
                            <Pill tone={slide.enabled ? "success" : "muted"}>{slide.enabled ? "On" : "Off"}</Pill>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            <button type="button" className={btn("ghost", "sm")} onClick={() => moveSlide(slide.id, -1)}><ArrowUp className="size-3.5" /></button>
                            <button type="button" className={btn("ghost", "sm")} onClick={() => moveSlide(slide.id, 1)}><ArrowDown className="size-3.5" /></button>
                            <Switch on={slide.enabled} onToggle={() => updateSlide(slide.id, { enabled: !slide.enabled })} label="Slide enabled" />
                            <button type="button" className={btn("ghost", "sm")} onClick={() => removeSlide(slide.id)}><Trash2 className="size-3.5 text-danger" /></button>
                          </div>
                        </div>
                        <div className="grid gap-3 lg:grid-cols-[1fr_1fr_160px]">
                          <div className="space-y-2">
                            <Field label="Title"><input className="input h-9 w-full" value={slide.title} onChange={(e) => updateSlide(slide.id, { title: e.target.value })} /></Field>
                            <Field label="Subtitle"><input className="input h-9 w-full" value={slide.subtitle} onChange={(e) => updateSlide(slide.id, { subtitle: e.target.value })} /></Field>
                            <div className="grid grid-cols-2 gap-2">
                              <Field label="CTA label"><input className="input h-9 w-full" value={slide.ctaLabel} onChange={(e) => updateSlide(slide.id, { ctaLabel: e.target.value })} /></Field>
                              <Field label="CTA opens">
                                <select className="input h-9 w-full" value={slide.ctaTab} onChange={(e) => updateSlide(slide.id, { ctaTab: e.target.value as MobileHeroSlide["ctaTab"] })}>
                                  <option value="home">Feed</option>
                                  <option value="learning">Learning</option>
                                  <option value="clubs">Clubs</option>
                                  <option value="profile">Profile</option>
                                  <option value="">None</option>
                                </select>
                              </Field>
                            </div>
                          </div>
                          <div className="space-y-2">
                            <Field label="Image URL / upload">
                              <input className="input h-9 w-full font-mono text-[11px]" value={slide.imageUrl} onChange={(e) => updateSlide(slide.id, { imageUrl: e.target.value })} placeholder="https://… or upload" />
                            </Field>
                            <label className={cn(btn("soft", "sm"), "inline-flex cursor-pointer")}>
                              <Upload className="size-3.5" /> Upload image
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={async (e) => {
                                  const f = e.target.files?.[0];
                                  if (!f) return;
                                  const url = await uploadBrandingAsset(f);
                                  if (url) updateSlide(slide.id, { imageUrl: url });
                                  e.target.value = "";
                                }}
                              />
                            </label>
                            <Field label="Accent">
                              <div className="flex gap-2">
                                <input type="color" className="h-9 w-12 rounded-lg border border-line p-1" value={slide.accent} onChange={(e) => updateSlide(slide.id, { accent: e.target.value })} />
                                <input className="input h-9 flex-1 font-mono text-[11px]" value={slide.accent} onChange={(e) => updateSlide(slide.id, { accent: e.target.value })} />
                              </div>
                            </Field>
                          </div>
                          <div
                            className="min-h-[120px] rounded-xl border border-line"
                            style={{
                              background: slide.imageUrl
                                ? `url(${slide.imageUrl}) center/cover`
                                : `linear-gradient(135deg, ${slide.accent}, ${cfg.branding.primaryColor})`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            ),
          },
          {
            id: "gallery",
            label: "Gallery & media",
            badge: cfg.gallery.filter((g) => g.enabled).length,
            content: (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold">Media gallery</p>
                    <p className="text-[11px] text-ink-3">Icons, splash, banners and story art the app can render</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2 text-[12px]">
                      <span className="text-ink-3">Show strip in app</span>
                      <Switch on={cfg.features.galleryStrip} onToggle={() => patchFeature("galleryStrip")} label="Gallery strip" />
                    </div>
                    <button type="button" className={btn("primary", "sm")} onClick={addGalleryItem}>
                      <Plus className="size-3.5" /> Add asset
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {cfg.gallery.map((item) => (
                    <div key={item.id} className={cn("card space-y-3 p-4", !item.enabled && "opacity-55")}>
                      <div className="flex items-center justify-between gap-2">
                        <select
                          className="input h-8 w-auto text-[11px] font-semibold"
                          value={item.kind}
                          onChange={(e) => updateGallery(item.id, { kind: e.target.value as MobileGalleryItem["kind"] })}
                        >
                          <option value="icon">Icon</option>
                          <option value="splash">Splash</option>
                          <option value="banner">Banner</option>
                          <option value="image">Image</option>
                          <option value="story">Story</option>
                        </select>
                        <div className="flex items-center gap-2">
                          <Switch on={item.enabled} onToggle={() => updateGallery(item.id, { enabled: !item.enabled })} label={item.label} />
                          <button type="button" className={btn("ghost", "sm")} onClick={() => removeGallery(item.id)}>
                            <Trash2 className="size-3.5 text-danger" />
                          </button>
                        </div>
                      </div>
                      <div className="flex h-28 items-center justify-center overflow-hidden rounded-xl border border-dashed border-line bg-card-2">
                        {item.url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={item.url} alt={item.label} className="h-full w-full object-cover" />
                        ) : (
                          <Images className="size-6 text-ink-3" />
                        )}
                      </div>
                      <input className="input h-9 w-full" value={item.label} onChange={(e) => updateGallery(item.id, { label: e.target.value })} placeholder="Label" />
                      <input className="input h-9 w-full font-mono text-[11px]" value={item.url} onChange={(e) => updateGallery(item.id, { url: e.target.value })} placeholder="Image URL" />
                      <label className={cn(btn("soft", "sm"), "inline-flex cursor-pointer")}>
                        <Upload className="size-3.5" /> Upload
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const url = await uploadBrandingAsset(f);
                            if (url) updateGallery(item.id, { url });
                            e.target.value = "";
                          }}
                        />
                      </label>
                    </div>
                  ))}
                </div>
              </div>
            ),
          },
          {
            id: "features",
            label: "Features & tabs",
            content: (
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="Feature toggles" sub="Instant on/off without a store rebuild">
                  <div className="space-y-2">
                    {(
                      [
                        { k: "stories" as const, label: "Stories row", desc: "Horizontal story rings on Feed", icon: Sparkles },
                        { k: "heroSlideshow" as const, label: "Hero slideshow", desc: "Carousel above the feed", icon: GalleryHorizontal },
                        { k: "galleryStrip" as const, label: "Gallery strip", desc: "Published media strip in-app", icon: Images },
                        { k: "marketSearch" as const, label: "Market search", desc: "Search + filter chips", icon: Store },
                        { k: "composer" as const, label: "Composer bar", desc: "Share an update prompt", icon: Eye },
                        { k: "suppliersRail" as const, label: "Suppliers for you", desc: "Recommended products rail on Feed", icon: Store },
                        { k: "peopleRail" as const, label: "People to know", desc: "Suggested people rail on Feed", icon: Users },
                        { k: "trustScores" as const, label: "Trust scores", desc: "Show trust chips on posts", icon: Check },
                        { k: "profileTrustRing" as const, label: "Profile trust ring", desc: "SVG ring on profile", icon: Settings2 },
                        { k: "liveBadge" as const, label: "LIVE badge", desc: "Realtime pill in header", icon: Layers },
                        { k: "haptics" as const, label: "Haptics", desc: "Tactile feedback on actions", icon: Smartphone },
                        { k: "blurEffects" as const, label: "Blur chrome", desc: "Glass header / tab bar", icon: Palette },
                        { k: "pullToRefresh" as const, label: "Pull to refresh", desc: "Native refresh control", icon: RefreshCw },
                        { k: "pushNotifications" as const, label: "Push notifications", desc: "Reserve for FCM/APNs", icon: Sparkles },
                      ] as const
                    ).map((f) => (
                      <FeatureToggle
                        key={f.k}
                        label={f.label}
                        desc={f.desc}
                        icon={f.icon}
                        on={cfg.features[f.k]}
                        onToggle={() => patchFeature(f.k)}
                      />
                    ))}
                  </div>
                </Panel>

                <div className="space-y-4">
                  <Panel title="Bottom tabs" sub="Disable a tab to hide it from the Expo shell">
                    <div className="space-y-2">
                      {(
                        [
                          { k: "home" as const, label: "Feed", desc: "Feed & Explore" },
                          { k: "learning" as const, label: "Learning", desc: "Courses & lessons" },
                          { k: "clubs" as const, label: "Communities", desc: "Communities & district channels" },
                          { k: "profile" as const, label: "Profile", desc: "Account & settings" },
                        ] as const
                      ).map((t) => (
                        <FeatureToggle
                          key={t.k}
                          label={t.label}
                          desc={t.desc}
                          icon={Smartphone}
                          on={cfg.screens[t.k]}
                          onToggle={() => patchScreen(t.k)}
                        />
                      ))}
                    </div>
                  </Panel>

                  <Panel title="Ops switches" sub="Hard gates for the whole app">
                    <div className="space-y-3">
                      <FeatureToggle
                        label="Maintenance mode"
                        desc="Blocks the app with a branded message"
                        icon={Wrench}
                        on={cfg.maintenanceMode}
                        onToggle={() => updateMobileConfig({ maintenanceMode: !cfg.maintenanceMode })}
                      />
                      <FeatureToggle
                        label="Force update"
                        desc="Prompt users below min version to update"
                        icon={CloudUpload}
                        on={cfg.forceUpdate}
                        onToggle={() => updateMobileConfig({ forceUpdate: !cfg.forceUpdate })}
                      />
                      <Field label="Maintenance message">
                        <textarea
                          className="input min-h-[72px] w-full py-2"
                          value={cfg.maintenanceMessage}
                          onChange={(e) => updateMobileConfig({ maintenanceMessage: e.target.value })}
                        />
                      </Field>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Min app version">
                          <input className="input h-9 w-full" value={cfg.minAppVersion} onChange={(e) => updateMobileConfig({ minAppVersion: e.target.value })} />
                        </Field>
                        <Field label="Support email">
                          <input className="input h-9 w-full" value={cfg.supportEmail} onChange={(e) => updateMobileConfig({ supportEmail: e.target.value })} />
                        </Field>
                        <Field label="Support mobile" hint="Shown in-app and on /v1/platform">
                          <input className="input h-9 w-full" placeholder="+91 90000 00000" value={cfg.supportPhone} onChange={(e) => updateMobileConfig({ supportPhone: e.target.value })} />
                        </Field>
                        <Field label="iOS store URL">
                          <input className="input h-9 w-full font-mono text-[11px]" value={cfg.storeUrlIos} onChange={(e) => updateMobileConfig({ storeUrlIos: e.target.value })} />
                        </Field>
                        <Field label="Android store URL">
                          <input className="input h-9 w-full font-mono text-[11px]" value={cfg.storeUrlAndroid} onChange={(e) => updateMobileConfig({ storeUrlAndroid: e.target.value })} />
                        </Field>
                      </div>
                    </div>
                  </Panel>
                </div>
              </div>
            ),
          },
          {
            id: "publish",
            label: "Publish guide",
            content: (
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="How hybrid config works" sub="Admin → cloud → Expo">
                  <ol className="space-y-3 text-[13px] text-ink-2">
                    <li className="flex gap-2"><span className="font-extrabold text-brand">1.</span> Edit branding, slides, gallery and toggles here (draft in browser).</li>
                    <li className="flex gap-2"><span className="font-extrabold text-brand">2.</span> Click <strong>Publish to app</strong> — upserts <code className="rounded bg-card-2 px-1 text-[11px]">system_settings.mobile_app</code>.</li>
                    <li className="flex gap-2"><span className="font-extrabold text-brand">3.</span> Expo clients fetch on boot + cache offline in AsyncStorage.</li>
                    <li className="flex gap-2"><span className="font-extrabold text-brand">4.</span> Store icon binaries still ship via EAS/`app.json` — remote URLs update in-app chrome immediately.</li>
                  </ol>
                  <button type="button" className={cn(btn("primary"), "mt-4")} disabled={publishing} onClick={() => void onPublish()}>
                    <CloudUpload className="size-4" /> Publish config v{cfg.version + 1}
                  </button>
                </Panel>
                <Panel title="Payload snapshot" sub="What devices will receive">
                  <pre className="max-h-[360px] overflow-auto rounded-xl bg-card-2 p-3 font-mono text-[10px] text-ink-2">
                    {JSON.stringify(
                      {
                        version: cfg.version,
                        publishedAt: cfg.publishedAt,
                        branding: { ...cfg.branding, iconUrl: cfg.branding.iconUrl ? "[set]" : "", splashUrl: cfg.branding.splashUrl ? "[set]" : "" },
                        features: cfg.features,
                        screens: cfg.screens,
                        heroSlides: cfg.heroSlides.map((s) => ({ ...s, imageUrl: s.imageUrl ? "[set]" : "" })),
                        gallery: cfg.gallery.map((g) => ({ ...g, url: g.url ? "[set]" : "" })),
                        maintenanceMode: cfg.maintenanceMode,
                        forceUpdate: cfg.forceUpdate,
                      },
                      null,
                      2,
                    )}
                  </pre>
                </Panel>
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
