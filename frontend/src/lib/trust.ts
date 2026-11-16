import type { LucideIcon } from "@/components/ui/icons";
import { BadgeCheck, Circle, Gem, ShieldCheck } from "@/components/ui/icons";

/* ---------------------------------------------------------------------------
   Trust & Verification — one language across the platform.
   Levels 0–6, and a 0–100 score shown as a band (never a raw algorithm).
--------------------------------------------------------------------------- */

export type TrustLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const TRUST_LEVELS: Record<TrustLevel, { label: string; icon: LucideIcon; cls: string }> = {
  0: { label: "Unverified", icon: Circle, cls: "text-ink-3" },
  1: { label: "Email Verified", icon: BadgeCheck, cls: "text-brand" },
  2: { label: "Phone Verified", icon: BadgeCheck, cls: "text-brand" },
  3: { label: "Identity Verified", icon: BadgeCheck, cls: "text-brand" },
  4: { label: "Business Verified", icon: ShieldCheck, cls: "text-brand" },
  5: { label: "Premium Verified", icon: ShieldCheck, cls: "text-gold" },
  6: { label: "Enterprise Verified", icon: Gem, cls: "text-analytics" },
};

export function trustBand(score: number): { label: string; cls: string } {
  if (score >= 85) return { label: "Excellent", cls: "bg-success/10 text-success" };
  if (score >= 70) return { label: "Very Good", cls: "bg-brand/10 text-brand" };
  if (score >= 55) return { label: "Good", cls: "bg-community/10 text-community" };
  if (score >= 40) return { label: "Average", cls: "bg-warning/10 text-warning" };
  return { label: "Needs Improvement", cls: "bg-danger/10 text-danger" };
}

export const REPORT_REASONS = [
  "Scam or fraud",
  "Spam",
  "Fake business or product",
  "Inappropriate content",
  "Copyright violation",
  "Fake reviews",
];
