import { businesses } from "./mock";
import { slugify } from "./entities";

/* ---------------------------------------------------------------------------
   Geo/location data for the Maps & Nearby screen. Pins are generated
   DETERMINISTICALLY (sin-hashed jitter, no Math.random) so SSR and CSR agree —
   no hydration mismatch. Every pin is a business "opportunity", per the spec.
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

/* deterministic pseudo-random in [0,1) from two integers */
function h(i: number, s: number): number {
  const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

const KINDS: PinKind[] = ["manufacturer", "supplier", "distributor", "retailer", "service", "warehouse"];
const CATS = ["Textiles", "Engineering", "Packaging", "Food & FMCG", "Logistics", "Home Decor", "Electricals", "Chemicals"];
const AREAS = ["Industrial Estate", "MIDC", "Export Zone", "Trade Hub", "Cluster", "Works", "Enterprises", "Industries"];

function categoryOf(b: (typeof businesses)[number]): string {
  return b.category;
}
function kindOf(cat: string): PinKind {
  if (/logistic|freight|warehouse/i.test(cat)) return "warehouse";
  if (/packag|engineer|textile|food|manufact/i.test(cat)) return "manufacturer";
  if (/decor|retail/i.test(cat)) return "retailer";
  return "supplier";
}

function realPins(): MapPin[] {
  return businesses.map((b) => ({
    id: b.id,
    name: b.name,
    lat: b.lat,
    lng: b.lng,
    kind: kindOf(b.category),
    category: categoryOf(b),
    city: b.city,
    trust: Math.round(b.rating * 20),
    rating: b.rating,
    verified: b.gst,
    open: true,
    slug: slugify(b.name),
    real: true,
  }));
}

/* ~4 opportunity pins clustered around each metro */
function opportunityPins(): MapPin[] {
  const out: MapPin[] = [];
  METROS.forEach((m, mi) => {
    for (let j = 0; j < 4; j++) {
      const seed = mi * 10 + j;
      const kind = KINDS[Math.floor(h(seed, 1) * KINDS.length)];
      const category = CATS[Math.floor(h(seed, 2) * CATS.length)];
      const area = AREAS[Math.floor(h(seed, 3) * AREAS.length)];
      const rating = 4 + Math.round(h(seed, 4) * 9) / 10;
      out.push({
        id: `op-${mi}-${j}`,
        name: `${m.name} ${category} ${area}`,
        lat: m.lat + (h(seed, 5) - 0.5) * 0.5,
        lng: m.lng + (h(seed, 6) - 0.5) * 0.5,
        kind,
        category,
        city: m.name,
        trust: 60 + Math.floor(h(seed, 7) * 38),
        rating,
        verified: h(seed, 8) > 0.35,
        open: h(seed, 9) > 0.25,
      });
    }
  });
  return out;
}

export const MAP_PINS: MapPin[] = [...realPins(), ...opportunityPins()];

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
