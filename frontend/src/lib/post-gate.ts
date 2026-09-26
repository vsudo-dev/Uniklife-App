/**
 * The posting gate, client side.
 *
 * The rule itself is a database trigger (migration 0119) — this is the part
 * that makes it feel like guidance instead of a wall. It reads the same
 * `business_profile_status` the trigger reads, so the dialog can never list
 * requirements the server does not actually enforce, or miss one it does.
 *
 * Labels live here rather than in SQL because they are interface copy: they
 * name the field the way the form does, and they carry the link to it.
 */

import { supabase } from "@/lib/supabase/client";

export type GateField = "business" | "name" | "category" | "location" | "about" | "logo";

export type PostGate = {
  /** Has the check run at all? Until it has, nothing is blocked. */
  checked: boolean;
  complete: boolean;
  hasBusiness: boolean;
  missing: GateField[];
  filled: number;
  total: number;
  businessId?: string;
  businessName?: string;
  businessSlug?: string;
};

export const EMPTY_GATE: PostGate = {
  checked: false,
  complete: true,
  hasBusiness: true,
  missing: [],
  filled: 0,
  total: 0,
};

/** What each gap is called, and where it gets fixed. */
export const GATE_LABELS: Record<GateField, { label: string; help: string }> = {
  business: {
    label: "Create your business",
    help: "Your posts are published as a business, so there has to be one.",
  },
  name: { label: "Business name", help: "The name buyers will see on every post." },
  category: {
    label: "Category or industry",
    help: "How buyers filter for what you do.",
  },
  location: { label: "City or district", help: "Where you trade from." },
  about: {
    label: "About your business",
    help: "A couple of lines on what you make or sell — at least 40 characters.",
  },
  logo: { label: "Business logo", help: "The picture next to your name in the feed." },
};

/** Where the member goes to fix it. New businesses start at the create form. */
export function gateFixHref(gate: PostGate): string {
  return gate.hasBusiness ? "/businesses" : "/businesses/new";
}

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
      businessSlug: typeof r.business_slug === "string" ? r.business_slug : undefined,
    };
  } catch {
    return EMPTY_GATE;
  }
}

/**
 * Did this failure come from the gate?
 *
 * The trigger raises with a fixed prefix precisely so a blocked post can open
 * the dialog instead of showing "new row violates…" in a red toast.
 */
export function isGateError(message?: string | null): boolean {
  return !!message && message.includes("BUSINESS_PROFILE_INCOMPLETE");
}
