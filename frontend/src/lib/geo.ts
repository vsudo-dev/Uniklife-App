import { bucketOf } from "@/lib/business-categories";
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
  verified: boolean;
  open: boolean;
  slug?: string; // real businesses link to /business/[slug]
  real?: boolean;
  /** businesses.logo_url — rendered as a circular map marker when present. */
  logoUrl?: string;
  /** City-centre pin, not a real address (bulk import, 0264). */
  approximate?: boolean;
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

export const KIND_META: Record<PinKind, { label: string; color: string; iconName?: string }> = {
  manufacturer: { label: "Manufacturer", color: "#2563EB", iconName: "factory" },
  supplier: { label: "Supplier", color: "#D97706", iconName: "package" },
  distributor: { label: "Distributor", color: "#0284C7", iconName: "boxes" },
  retailer: { label: "Retailer", color: "#E11D48", iconName: "store" },
  service: { label: "Service", color: "#7C3AED", iconName: "briefcase" },
  warehouse: { label: "Warehouse / Logistics", color: "#0D9488", iconName: "truck" },
  community: { label: "Community", color: "#10B981", iconName: "users" },
  event: { label: "Event", color: "#EC4899", iconName: "calendar" },
};

export function kindOfCategory(cat: string): PinKind {
  if (!cat) return "supplier";
  if (/logistic|freight|warehouse|transport|supply chain/i.test(cat)) return "warehouse";
  if (/packag|engineer|textile|manufact|apparel|industrial|fabric/i.test(cat)) return "manufacturer";
  if (/decor|retail|fashion|jewel|store|shop/i.test(cat)) return "retailer";
  if (/service|consult|agency|tech|software|legal|financial/i.test(cat)) return "service";
  if (/distribut|wholesale|trade/i.test(cat)) return "distributor";
  return "supplier";
}

/** Empty — directory map uses live store businesses only (map-view.tsx). */
export const MAP_PINS: MapPin[] = [];

export const INDUSTRIES = [
  "All",
  "Manufacturing",
  "Suppliers & Wholesale",
  "Logistics & Freight",
  "Textiles & Apparel",
  "Engineering & Hardware",
  "Packaging",
  "Food & FMCG",
  "IT & Services",
  "Retail & Decor",
];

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

/** Map pin colour = the business's Directory bucket colour (bucketOf), the
    same taxonomy as the category chips and the mobile map. The old per-kind
    palette (KIND_META) disagreed with both, so it no longer drives colour. */
export function pinColor(p: Pick<MapPin, "category">): string {
  return bucketOf(p.category).color;
}
