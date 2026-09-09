"use client";

import { useState } from "react";
import { Crosshair, Loader2, MapPin, Navigation, Search, X } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Field } from "@/components/ui/modal";
import { cn } from "@/lib/utils";

export type BusinessLocationValue = {
  lat: number | null;
  lng: number | null;
  address?: string;
  city?: string;
};

type GeoResult = { address: string; city: string };

/**
 * Pin the business on a map — GPS, address search, or manual lat/lng.
 * Uses Nominatim / OpenStreetMap (same stack as the directory map).
 */
export function BusinessLocationPicker({
  value,
  onChange,
}: {
  value: BusinessLocationValue;
  onChange: (next: BusinessLocationValue) => void;
}) {
  const [busy, setBusy] = useState<"gps" | "search" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [searchQ, setSearchQ] = useState(
    () => value.address || [value.city].filter(Boolean).join(", ") || "",
  );

  const hasPin =
    typeof value.lat === "number" &&
    typeof value.lng === "number" &&
    Number.isFinite(value.lat) &&
    Number.isFinite(value.lng);

  async function reverseGeocode(lat: number, lng: number): Promise<GeoResult> {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=16&addressdetails=1`;
      const res = await fetch(url, {
        headers: {
          Accept: "application/json",
        },
      });
      if (!res.ok) return { address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, city: "" };
      const data = (await res.json()) as {
        display_name?: string;
        address?: {
          city?: string;
          town?: string;
          village?: string;
          state_district?: string;
          suburb?: string;
          county?: string;
        };
      };
      const a = data.address ?? {};
      const city =
        a.city || a.town || a.village || a.state_district || a.suburb || a.county || "";
      return {
        address: data.display_name || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        city,
      };
    } catch {
      return { address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, city: "" };
    }
  }

  async function forwardGeocode(query: string): Promise<{
    lat: number;
    lng: number;
    address: string;
    city: string;
  } | null> {
    const q = query.trim();
    if (!q) return null;
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(q)}&limit=1&addressdetails=1`;
      const res = await fetch(url, { headers: { Accept: "application/json" } });
      if (!res.ok) return null;
      const rows = (await res.json()) as Array<{
        lat?: string;
        lon?: string;
        display_name?: string;
        address?: {
          city?: string;
          town?: string;
          village?: string;
          state_district?: string;
          suburb?: string;
          county?: string;
        };
      }>;
      const hit = rows[0];
      if (!hit?.lat || !hit?.lon) return null;
      const lat = Number(hit.lat);
      const lng = Number(hit.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const a = hit.address ?? {};
      const city =
        a.city || a.town || a.village || a.state_district || a.suburb || a.county || "";
      return {
        lat,
        lng,
        address: hit.display_name || q,
        city,
      };
    } catch {
      return null;
    }
  }

  function geoErrorMessage(e: GeolocationPositionError): string {
    // POSITION_UNAVAILABLE=2, TIMEOUT=3, PERMISSION_DENIED=1
    if (e.code === 1) {
      return "Location permission denied. Allow location for this site in your browser settings, or search by address below.";
    }
    if (e.code === 3) {
      return "Location timed out. Try again near a window/outdoors, or search by address / city below.";
    }
    if (e.code === 2) {
      return "Device could not determine your position. Search by address / city below instead.";
    }
    return e.message?.trim()
      ? `${e.message}. You can also search by address below.`
      : "Could not get your location. Search by address / city below instead.";
  }

  /**
   * Robust GPS: prefer a quick network/wifi fix first, then high-accuracy.
   * enableHighAccuracy + maximumAge:0 alone often times out on desktop / indoors.
   */
  function getPosition(): Promise<GeolocationPosition> {
    return new Promise((resolve, reject) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        reject(Object.assign(new Error("unsupported"), { code: 0 }));
        return;
      }

      // Secure context required (https or localhost). HTTP LAN IPs fail.
      if (typeof window !== "undefined" && !window.isSecureContext) {
        reject(
          Object.assign(new Error("insecure"), {
            code: 1,
            message:
              "Location needs HTTPS (or localhost). Use address search below, or open the site over HTTPS.",
          }),
        );
        return;
      }

      const tryOnce = (opts: PositionOptions) =>
        new Promise<GeolocationPosition>((res, rej) => {
          navigator.geolocation.getCurrentPosition(res, rej, opts);
        });

      void (async () => {
        try {
          // 1) Fast / cached network location
          const pos = await tryOnce({
            enableHighAccuracy: false,
            timeout: 12_000,
            maximumAge: 120_000,
          });
          resolve(pos);
          return;
        } catch {
          /* fall through */
        }
        try {
          // 2) High-accuracy GPS (phones outdoors)
          const pos = await tryOnce({
            enableHighAccuracy: true,
            timeout: 20_000,
            maximumAge: 0,
          });
          resolve(pos);
        } catch (e) {
          reject(e);
        }
      })();
    });
  }

  async function applyCoords(lat: number, lng: number, partial?: Partial<BusinessLocationValue>) {
    const geo = await reverseGeocode(lat, lng);
    onChange({
      lat,
      lng,
      address: partial?.address ?? geo.address,
      city: (partial?.city || geo.city || value.city) ?? "",
    });
    if (partial?.address || geo.address) {
      setSearchQ(partial?.address || geo.address);
    }
    setHint("Location pin updated");
    setErr(null);
  }

  async function useCurrentLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setErr("Location is not supported in this browser. Search by address below.");
      return;
    }
    setBusy("gps");
    setErr(null);
    setHint(null);
    try {
      const pos = await getPosition();
      await applyCoords(pos.coords.latitude, pos.coords.longitude);
    } catch (e) {
      const ge = e as GeolocationPositionError & { message?: string; code?: number };
      if (ge?.message?.includes("HTTPS") || ge?.message?.includes("insecure")) {
        setErr(ge.message);
      } else if (typeof ge?.code === "number") {
        setErr(geoErrorMessage(ge as GeolocationPositionError));
      } else {
        setErr("Could not get your location. Search by address / city below instead.");
      }
    } finally {
      setBusy(null);
    }
  }

  async function searchAddress() {
    const q = searchQ.trim();
    if (!q) {
      setErr("Enter a city, area, or full address to pin");
      return;
    }
    setBusy("search");
    setErr(null);
    setHint(null);
    try {
      const hit = await forwardGeocode(q);
      if (!hit) {
        setErr("No place found for that search — try a fuller address (e.g. area, city, India)");
        return;
      }
      onChange({
        lat: hit.lat,
        lng: hit.lng,
        address: hit.address,
        city: hit.city || value.city || "",
      });
      setSearchQ(hit.address);
      setHint("Pin set from address search");
    } catch {
      setErr("Address lookup failed — check your connection and try again");
    } finally {
      setBusy(null);
    }
  }

  function clearPin() {
    onChange({ lat: null, lng: null, address: "", city: value.city });
    setErr(null);
    setHint(null);
  }

  const mapSrc = hasPin
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${value.lng! - 0.02}%2C${value.lat! - 0.015}%2C${value.lng! + 0.02}%2C${value.lat! + 0.015}&layer=mapnik&marker=${value.lat}%2C${value.lng}`
    : null;

  return (
    <div className="space-y-3 rounded-2xl border border-line bg-card-2/40 p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[13px] font-bold">
            <MapPin className="size-4 text-brand" /> Business location pin
          </p>
          <p className="mt-0.5 text-[11px] text-ink-3">
            Shown on the Business Directory map — pin where customers find you.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={busy != null}
            onClick={() => void useCurrentLocation()}
            className={cn(btn("primary", "sm"), "min-h-10 touch-manipulation")}
          >
            {busy === "gps" ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Crosshair className="size-3.5" />
            )}
            {busy === "gps" ? "Locating…" : "Use current location"}
          </button>
          {hasPin && (
            <button
              type="button"
              onClick={clearPin}
              className={cn(btn("soft", "sm"), "min-h-10 touch-manipulation")}
            >
              <X className="size-3.5" /> Clear pin
            </button>
          )}
        </div>
      </div>

      {/* Address search — works even when GPS is blocked / fails */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold text-ink-2">Search address or city</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            className="input min-h-11 flex-1 text-[13px] sm:min-h-9"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void searchAddress();
              }
            }}
            placeholder="e.g. Ring Road, Surat, Gujarat"
            disabled={busy != null}
          />
          <button
            type="button"
            disabled={busy != null}
            onClick={() => void searchAddress()}
            className={cn(btn("outline", "sm"), "min-h-11 shrink-0 touch-manipulation sm:min-h-9")}
          >
            {busy === "search" ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Search className="size-3.5" />
            )}
            {busy === "search" ? "Searching…" : "Pin from address"}
          </button>
        </div>
      </div>

      {err && (
        <p className="rounded-xl border border-danger/25 bg-danger/5 px-3 py-2 text-[12px] leading-snug text-danger">
          {err}
        </p>
      )}
      {hint && !err && (
        <p className="rounded-xl border border-success/25 bg-success/5 px-3 py-2 text-[12px] text-success">
          {hint}
        </p>
      )}

      {hasPin ? (
        <>
          <div className="overflow-hidden rounded-xl border border-line bg-card">
            <iframe
              title="Business map pin"
              src={mapSrc!}
              className="h-44 w-full border-0"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Latitude">
              <input
                className="input font-mono text-[12px]"
                type="number"
                step="any"
                value={value.lat ?? ""}
                onChange={(e) => {
                  const lat = e.target.value === "" ? null : Number(e.target.value);
                  onChange({
                    ...value,
                    lat: lat != null && Number.isFinite(lat) ? lat : null,
                  });
                }}
              />
            </Field>
            <Field label="Longitude">
              <input
                className="input font-mono text-[12px]"
                type="number"
                step="any"
                value={value.lng ?? ""}
                onChange={(e) => {
                  const lng = e.target.value === "" ? null : Number(e.target.value);
                  onChange({
                    ...value,
                    lng: lng != null && Number.isFinite(lng) ? lng : null,
                  });
                }}
              />
            </Field>
          </div>
          <Field label="Address / area on pin">
            <input
              className="input text-[13px]"
              value={value.address ?? ""}
              onChange={(e) => onChange({ ...value, address: e.target.value })}
              placeholder="Street, area, landmark…"
            />
          </Field>
          <a
            href={`https://www.google.com/maps?q=${value.lat},${value.lng}`}
            target="_blank"
            rel="noreferrer"
            className={cn(btn("soft", "sm"), "inline-flex min-h-10 touch-manipulation")}
          >
            <Navigation className="size-3.5" /> Open in Google Maps
          </a>
        </>
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line-strong bg-card px-4 py-6 text-center sm:py-8">
          <MapPin className="size-8 text-ink-3" />
          <p className="text-[13px] font-semibold text-ink-2">No pin yet</p>
          <p className="max-w-sm text-[11px] leading-relaxed text-ink-3">
            Tap <strong>Use current location</strong> at your shop/office, or{" "}
            <strong>Pin from address</strong> if GPS is unavailable.
          </p>
        </div>
      )}
    </div>
  );
}
