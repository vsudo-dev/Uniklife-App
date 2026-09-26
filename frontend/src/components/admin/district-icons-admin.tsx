"use client";

/**
 * District icons for the business directory's "Browse by district" tiles.
 *
 * Every district from the registry, plus any other place name a listing
 * actually carries, each with an upload slot. What is set here shows on the
 * website and in the app at the same size (DISTRICT_ICON_SIZE). Saved as one
 * `system_settings` row — see migration 0253.
 */
import { useEffect, useMemo, useState } from "react";
import { ImagePlus, Loader2, MapPin, Search, Trash2 } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { supabase } from "@/lib/supabase/client";
import { SectionHead } from "./widgets";
import { DISTRICTS, STATE_CODES, STATE_LABEL } from "@/lib/districts";
import {
  DISTRICT_ICON_RADIUS,
  DISTRICT_ICON_SIZE,
  districtKey,
  fetchDistrictIcons,
  saveDistrictIcons,
} from "@/lib/district-icons";
import { uploadCmsImage } from "@/lib/cms";
import { toast } from "@/lib/store";

export function DistrictIconsAdmin() {
  /* District/city names businesses actually carry, so nothing browsable is
     missing. Read here rather than handed in: this used to be a modal on the
     Businesses screen borrowing its list, and is its own tab now. */
  const [listingPlaces, setListingPlaces] = useState<string[]>([]);
  const [icons, setIcons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setLoading(true);
    void fetchDistrictIcons().then((cfg) => {
      setIcons(cfg.icons);
      setLoading(false);
      setDirty(false);
    });
    if (supabase) {
      void supabase
        .from("businesses")
        .select("district, city")
        .limit(2000)
        .then(({ data }) => {
          setListingPlaces(
            (data ?? [])
              .map((b) => {
                const r = b as { district?: string | null; city?: string | null };
                return String(r.district || r.city || "");
              })
              .filter(Boolean),
          );
        });
    }
  }, []);

  const groups = useMemo(() => {
    const known = new Set(DISTRICTS.map((d) => d.name));
    const extras = [...new Set(listingPlaces.map((p) => districtKey(p)).filter((p) => p && !known.has(p)))].sort();
    const match = (n: string) => !q.trim() || n.toLowerCase().includes(q.trim().toLowerCase());
    return [
      ...STATE_CODES.map((s) => ({
        label: STATE_LABEL[s],
        names: DISTRICTS.filter((d) => d.state === s).map((d) => d.name).filter(match),
      })),
      { label: "Other places in listings", names: extras.filter(match) },
    ].filter((g) => g.names.length > 0);
  }, [listingPlaces, q]);

  async function upload(name: string, file: File | undefined) {
    if (!file) return;
    setBusy(name);
    const { url, error } = await uploadCmsImage(file);
    setBusy(null);
    if (!url) {
      toast(error || "Upload failed", "danger");
      return;
    }
    setIcons((prev) => ({ ...prev, [name]: url }));
    setDirty(true);
  }

  function remove(name: string) {
    setIcons((prev) => {
      const next = { ...prev };
      delete next[name];
      return next;
    });
    setDirty(true);
  }

  async function save() {
    setSaving(true);
    const { error } = await saveDistrictIcons({ icons });
    setSaving(false);
    if (error) {
      toast(`Could not save: ${error}`, "danger");
      return;
    }
    setDirty(false);
    toast("District icons saved — live on web and app", "success");
  }

  const setCount = Object.keys(icons).length;

  return (
    <div className="space-y-4">
      <SectionHead
        title="District icons"
        sub={`Custom icons for the directory's district tiles · ${setCount} set · square image, shown at ${DISTRICT_ICON_SIZE}×${DISTRICT_ICON_SIZE} on web and app`}
        actions={
          <button type="button" className={btn("primary", "sm")} disabled={!dirty || saving} onClick={() => void save()}>
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : null}
            Save icons
          </button>
        }
      />
      <div className="space-y-4">
        <label className="relative block">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" />
          <input
            className="input w-full pl-9"
            placeholder="Find a district…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>

        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-ink-3">
            <Loader2 className="size-4 animate-spin" /> Loading…
          </div>
        ) : (
          groups.map((g) => (
            <div key={g.label} className="space-y-2">
              <div className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">{g.label}</div>
              <div className="grid gap-2 sm:grid-cols-2">
                {g.names.map((name) => {
                  const url = icons[name];
                  return (
                    <div key={name} className="flex items-center gap-3 rounded-xl border border-line p-2.5">
                      {/* Exactly what the directory tile draws. */}
                      <span
                        className="flex shrink-0 items-center justify-center overflow-hidden bg-brand-soft"
                        style={{ width: DISTRICT_ICON_SIZE, height: DISTRICT_ICON_SIZE, borderRadius: DISTRICT_ICON_RADIUS }}
                      >
                        {url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={url} alt="" className="size-full object-cover" />
                        ) : (
                          <MapPin className="size-4 text-brand" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[13px] font-bold">{name}</span>
                      <label className={btn("soft", "sm") + " cursor-pointer"}>
                        {busy === name ? <Loader2 className="size-3.5 animate-spin" /> : <ImagePlus className="size-3.5" />}
                        {url ? "Replace" : "Upload"}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          disabled={busy !== null}
                          onChange={(e) => {
                            void upload(name, e.target.files?.[0]);
                            e.target.value = "";
                          }}
                        />
                      </label>
                      {url ? (
                        <button
                          type="button"
                          className={btn("ghost", "sm")}
                          onClick={() => remove(name)}
                          aria-label={`Remove ${name} icon`}
                        >
                          <Trash2 className="size-3.5 text-danger" />
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
