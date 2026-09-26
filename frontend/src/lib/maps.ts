/**
 * "Open in maps" — one destination model + URL builders shared by every
 * Directions affordance (chat locations, business profile). The web has no
 * native app-picker, so callers render a themed chooser instead of guessing
 * an app or silently no-oping.
 */

export type MapsDestination = {
  /** Place name — a business name, "Home", etc. */
  label: string;
  /** Street address / city, combined with the label for the text query. */
  address?: string;
  lat?: number | null;
  lng?: number | null;
};

function hasCoords(d: MapsDestination): boolean {
  return (
    typeof d.lat === "number" &&
    typeof d.lng === "number" &&
    Number.isFinite(d.lat) &&
    Number.isFinite(d.lng) &&
    !(d.lat === 0 && d.lng === 0)
  );
}

/** Human-readable address line — also what we search on when there's no pin. */
export function mapsDisplayAddress(d: MapsDestination): string {
  return [d.label, d.address].filter(Boolean).join(", ");
}

/** Best available destination string: coordinates when we have them, else the address text. */
function destinationQuery(d: MapsDestination): string {
  return hasCoords(d) ? `${d.lat},${d.lng}` : mapsDisplayAddress(d);
}

export function googleMapsUrl(d: MapsDestination): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destinationQuery(d))}`;
}

export function appleMapsUrl(d: MapsDestination): string {
  return `https://maps.apple.com/?daddr=${encodeURIComponent(destinationQuery(d))}`;
}

export function wazeUrl(d: MapsDestination): string {
  return `https://waze.com/ul?q=${encodeURIComponent(destinationQuery(d))}&navigate=yes`;
}

/** True once there's enough to actually search on — gates rendering the Directions affordance. */
export function hasMapsDestination(d: MapsDestination): boolean {
  return hasCoords(d) || !!d.label?.trim() || !!d.address?.trim();
}
