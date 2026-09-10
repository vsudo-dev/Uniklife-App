"use client";

/**
 * Admin → Branding.
 *
 * One job: replace the brand mark without a deploy. The logo is stored as a URL
 * in `system_settings.branding`, so changing it is a row update rather than a
 * build — which is the difference between "we can change the logo" and "we can
 * change the logo on a Tuesday afternoon".
 *
 * The upload goes to R2 through the storage gateway like every other upload in
 * the platform. Pasting a URL is also allowed, because sometimes the asset
 * already lives somewhere.
 */

import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, RotateCw, Upload } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/store";
import { confirmDialog } from "@/lib/confirm";
import { uploadCmsImage } from "@/lib/cms";
import {
  DEFAULT_LOGO_URL,
  clearBrandingCache,
  fetchBranding,
  saveBranding,
} from "@/lib/branding";

/* What the mark is actually used for, so the size guidance is not arbitrary. */
const MARK = {
  ideal: "1024 × 1024",
  min: 512,
  maxMb: 3,
};

export function BrandingAdmin() {
  const [logoUrl, setLogoUrl] = useState(DEFAULT_LOGO_URL);
  const [saved, setSaved] = useState(DEFAULT_LOGO_URL);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    clearBrandingCache();
    const b = await fetchBranding();
    setLogoUrl(b.logoUrl);
    setSaved(b.logoUrl);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = logoUrl !== saved;

  async function onSave() {
    setBusy(true);
    const { error } = await saveBranding({ logoUrl: logoUrl.trim() || DEFAULT_LOGO_URL });
    setBusy(false);
    if (error) return toast(error, "danger");
    setSaved(logoUrl);
    toast("Branding saved — the new mark appears across the platform", "success");
  }

  async function onUpload(file: File) {
    if (!file.type.startsWith("image/")) return toast("Choose an image", "danger");

    /* Check the pixels before spending an upload. A mark below 512 is soft on a
       desktop header and unusable as an app icon. */
    const size = await new Promise<{ w: number; h: number }>((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new window.Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve({ w: img.naturalWidth, h: img.naturalHeight });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve({ w: 0, h: 0 });
      };
      img.src = url;
    });

    if (size.w && (size.w < MARK.min || size.h < MARK.min)) {
      return toast(
        `That mark is ${size.w}×${size.h}. It needs to be at least ${MARK.min}×${MARK.min}, or it will be soft in the header and unusable as an app icon.`,
        "danger",
      );
    }
    if (size.w && Math.abs(size.w - size.h) > Math.max(size.w, size.h) * 0.02) {
      toast("That mark is not square — it will be cropped to a square everywhere it is used.", "info");
    }

    setBusy(true);
    const { url, error } = await uploadCmsImage(file);
    setBusy(false);
    if (error || !url) return toast(error || "Upload failed", "danger");
    setLogoUrl(url);
    toast("Uploaded — press Save to publish it", "success");
  }

  if (loading) {
    return (
      <div className="grid place-items-center py-16">
        <Loader2 className="size-6 animate-spin text-ink-3" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <header>
        <h2 className="text-lg font-black text-ink">Branding</h2>
        <p className="text-xs text-ink-3">
          The mark used across the web app, the sign-in screen and the mobile app.
          Changing it here takes effect without a deploy.
        </p>
      </header>

      <section className="rounded-2xl border border-line bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-start gap-5">
          {/* Shown on both grounds, because it has to survive both. */}
          <div className="flex gap-3">
            <figure className="space-y-1.5">
              <span className="grid size-24 place-items-center rounded-2xl border border-line bg-card">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoUrl} alt="Brand mark on light" className="size-20 rounded-xl object-cover" />
              </span>
              <figcaption className="text-center text-[10px] font-bold text-ink-3">On light</figcaption>
            </figure>
            <figure className="space-y-1.5">
              <span className="grid size-24 place-items-center rounded-2xl border border-line bg-ink">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoUrl} alt="Brand mark on dark" className="size-20 rounded-xl object-cover" />
              </span>
              <figcaption className="text-center text-[10px] font-bold text-ink-3">On dark</figcaption>
            </figure>
          </div>

          <div className="min-w-[16rem] flex-1 space-y-3">
            <label className="block space-y-1.5">
              <span className="block text-xs font-bold text-ink">Mark URL</span>
              <input
                className="w-full rounded-xl border border-line bg-card-2 px-3 py-2 text-sm text-ink placeholder:text-ink-3 focus:border-brand focus:outline-none"
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder={DEFAULT_LOGO_URL}
              />
              <span className="block text-[11px] leading-snug text-ink-3">
                {MARK.ideal} square works best — the same file becomes the header mark,
                the favicon and the app icon. Minimum {MARK.min}×{MARK.min}, under {MARK.maxMb} MB.
              </span>
            </label>

            <div className="flex flex-wrap gap-2">
              <label className={cn(btn("soft", "sm"), "cursor-pointer", busy && "pointer-events-none opacity-60")}>
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
                Upload a mark
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void onUpload(f);
                  }}
                />
              </label>

              <button
                type="button"
                className={btn("soft", "sm")}
                onClick={async () => {
                  const ok = await confirmDialog({
                    title: "Restore the shipped mark?",
                    description: "The platform goes back to the logo bundled with the app.",
                    confirmLabel: "Restore",
                  });
                  if (ok) setLogoUrl(DEFAULT_LOGO_URL);
                }}
              >
                <RotateCw className="size-3.5" />
                Restore default
              </button>

              <button
                type="button"
                disabled={!dirty || busy}
                className={cn(btn("primary", "sm"), (!dirty || busy) && "opacity-50")}
                onClick={() => void onSave()}
              >
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                Save
              </button>
            </div>

            {dirty && (
              <p className="text-[11px] font-semibold text-warning">
                Unsaved — the platform is still showing the previous mark.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Said plainly, because it is the thing that surprises people. */}
      <p className="rounded-xl border border-line bg-card-2 px-3.5 py-2.5 text-[11px] leading-relaxed text-ink-2">
        The web app and the sign-in screen pick this up immediately. The mobile app&rsquo;s
        launcher icon and the browser favicon are baked into their builds, so those two
        change on the next release rather than straight away.
      </p>
    </div>
  );
}
