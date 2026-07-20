/* ---------------------------------------------------------------------------
   Geo helpers for the Maps & Nearby screen.
   Directory map pins come from the live store (see map-view.tsx) —
   no mock business seeds here.
--------------------------------------------------------------------------- */

export type PinKind = "manufacturer" | "supplier" | "distributor" | "retailer" | "service" | "warehouse" | "community" | "event";

export type MapPin = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  kind: PinKind;
  category: string;
  city: string;
  trust: number;
  rating: number;
  verified: boolean;
  open: boolean;
  slug?: string; // real businesses link to /business/[slug]
  real?: boolean;
  /** businesses.logo_url — rendered as a circular map marker when present. */
  logoUrl?: string;
};

export const ME_LOCATION = { lat: 17.385, lng: 78.4867, city: "Hyderabad" }; // Venu's base

export const METROS = [
  { name: "Hyderabad", lat: 17.385, lng: 78.4867 },
  { name: "Mumbai", lat: 19.076, lng: 72.8777 },
  { name: "Delhi NCR", lat: 28.6139, lng: 77.209 },
  { name: "Bengaluru", lat: 12.9716, lng: 77.5946 },
  { name: "Surat", lat: 21.1702, lng: 72.8311 },
  { name: "Pune", lat: 18.5204, lng: 73.8567 },
  { name: "Ahmedabad", lat: 23.0225, lng: 72.5714 },
  { name: "Chennai", lat: 13.0827, lng: 80.2707 },
];

export const KIND_META: Record<PinKind, { label: string; color: string }> = {
  manufacturer: { label: "Manufacturer", color: "#2563EB" },
  supplier: { label: "Supplier", color: "#F59E0B" },
  distributor: { label: "Distributor", color: "#0891B2" },
  retailer: { label: "Retailer", color: "#EC4899" },
  service: { label: "Service", color: "#7C3AED" },
  warehouse: { label: "Warehouse", color: "#475569" },
  community: { label: "Community", color: "#10B981" },
  event: { label: "Event", color: "#EC4899" },
};

/** Empty — directory map uses live store businesses only (map-view.tsx). */
export const MAP_PINS: MapPin[] = [];

export const INDUSTRIES = ["Textiles", "Engineering", "Packaging", "Food & FMCG", "Logistics", "Home Decor", "Electricals"];

/* Haversine great-circle distance in km. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(s)));
}
