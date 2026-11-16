/**
 * The posting gate, on native.
 *
 * Mirror of frontend/src/lib/post-gate.ts. The rule itself is a database trigger
 * (migration 0119) and `business_profile_status` is the one definition both
 * platforms read, so this file can never show requirements the server does not
 * enforce.
 */
import { supabase } from "@/lib/supabase";

export type GateField = "business" | "name" | "category" | "location" | "about" | "logo";

export type PostGate = {
  checked: boolean;
  complete: boolean;
  hasBusiness: boolean;
  missing: GateField[];
  filled: number;
  total: number;
  businessId?: string;
  businessName?: string;
};

export const EMPTY_GATE: PostGate = {
  checked: false,
  complete: true,
  hasBusiness: true,
  missing: [],
  filled: 0,
  total: 0,
};

/** Field order matches the form, so the list reads as a path through it. */
export const GATE_ORDER: GateField[] = [
  "business",
  "name",
  "category",
  "location",
  "about",
  "logo",
];

export const GATE_LABELS: Record<GateField, { label: string; help: string }> = {
  business: {
    label: "Create your business",
    help: "Your posts are published as a business, so there has to be one.",
  },
  name: { label: "Business name", help: "The name buyers see on every post." },
  category: { label: "Category or industry", help: "How buyers filter for what you do." },
  location: { label: "City or district", help: "Where you trade from." },
  about: {
    label: "About your business",
    help: "A couple of lines on what you make or sell — at least 40 characters.",
  },
  logo: { label: "Business logo", help: "The picture next to your name in the feed." },
};

type Row = Record<string, unknown>;

export async function fetchPostGate(): Promise<PostGate> {
  if (!supabase) return EMPTY_GATE;
  try {
    const { data, error } = await supabase.rpc("business_profile_status");
    if (error || !data) return EMPTY_GATE;
    const r = data as Row;
    const missing = Array.isArray(r.missing) ? (r.missing as GateField[]) : [];
    return {
      checked: true,
      complete: r.complete === true,
      hasBusiness: r.has_business === true,
      missing,
      filled: Number(r.filled ?? 0),
      total: Number(r.total ?? missing.length),
      businessId: typeof r.business_id === "string" ? r.business_id : undefined,
      businessName: typeof r.business_name === "string" ? r.business_name : undefined,
    };
  } catch {
    return EMPTY_GATE;
  }
}

/**
 * Did this failure come from the gate?
 *
 * The trigger raises a fixed prefix so a blocked post opens the sheet that
 * lists the missing fields instead of a toast reading "new row violates…".
 */
export function isGateError(message?: string | null): boolean {
  return !!message && message.includes("BUSINESS_PROFILE_INCOMPLETE");
}

/** Where the member goes to fix it. */
export function gateFixRoute(gate: PostGate): string {
  return gate.hasBusiness ? "/businesses" : "/businesses/new";
}
