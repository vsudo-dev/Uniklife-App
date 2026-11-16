/**
 * Address ↔ coordinate lookup via Nominatim / OpenStreetMap — the same stack the
 * directory map already uses, so a pin placed here renders identically there.
 *
 * Mirrors frontend/src/components/business/business-location-picker.tsx so a business
 * pinned on mobile and one pinned on web resolve to the same address shape.
 *
 * Nominatim's usage policy requires a identifying User-Agent; browsers set one
 * automatically but React Native does not, so we send it explicitly.
 */

const BASE = "https://nominatim.openstreetmap.org";
const UA = "Uniklife-Mobile/1.0 (https://app.uniklife.com)";

export type GeoPlace = {
  lat: number;
  lng: number;
  /** Full display address. */
  address: string;
  /** Best-effort city/town for the `city` column. */
  city: string;
};

const HEADERS = { Accept: "application/json", "User-Agent": UA };

/** Nominatim nests the locality under several possible keys. */
function pickCity(a: Record<string, string | undefined> | undefined): string {
  if (!a) return "";
  return (
    a.city ||
    a.town ||
    a.village ||
    a.state_district ||
    a.suburb ||
    a.county ||
    ""
  );
}

function fmtCoords(lat: number, lng: number): string {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

/** Coordinates → address. Falls back to the raw coordinates, never throws. */
export async function reverseGeocode(lat: number, lng: number): Promise<GeoPlace> {
  const fallback: GeoPlace = { lat, lng, address: fmtCoords(lat, lng), city: "" };
  try {
    const res = await fetch(
      `${BASE}/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=16&addressdetails=1`,
      { headers: HEADERS },
    );
    if (!res.ok) return fallback;
    const data = (await res.json()) as {
      display_name?: string;
      address?: Record<string, string | undefined>;
    };
    return {
      lat,
      lng,
      address: data.display_name || fallback.address,
      city: pickCity(data.address),
    };
  } catch {
    return fallback;
  }
}

/** Address / city text → coordinates. Returns null when nothing matches. */
export async function forwardGeocode(query: string): Promise<GeoPlace | null> {
  const q = query.trim();
  if (!q) return null;
  try {
    const res = await fetch(
      `${BASE}/search?format=jsonv2&q=${encodeURIComponent(q)}&limit=1&addressdetails=1`,
      { headers: HEADERS },
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      lat?: string;
      lon?: string;
      display_name?: string;
      address?: Record<string, string | undefined>;
    }>;
    const hit = rows[0];
    if (!hit?.lat || !hit?.lon) return null;
    const lat = Number(hit.lat);
    const lng = Number(hit.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return {
      lat,
      lng,
      address: hit.display_name || q,
      city: pickCity(hit.address),
    };
  } catch {
    return null;
  }
}

/** Sanity-check a manually typed coordinate pair. */
export function validCoords(lat: unknown, lng: unknown): boolean {
  const a = Number(lat);
  const b = Number(lng);
  return (
    Number.isFinite(a) &&
    Number.isFinite(b) &&
    a >= -90 &&
    a <= 90 &&
    b >= -180 &&
    b <= 180 &&
    // 0,0 is in the Atlantic — almost always an unset value rather than a real pin.
    !(a === 0 && b === 0)
  );
}
