import { BadgeCheck } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

/**
 * The Official mark on a community.
 *
 * It answers one question a member actually has: is this run by Uniklife, or by
 * another member? That matters because an official district community is where
 * imported businesses are placed automatically, and people need to be able to tell it
 * apart from a lookalike someone else created.
 *
 * Only staff can set the flag behind this — enforced by a database trigger, not by
 * the UI (migration 0100) — so the badge cannot be faked by creating a community with
 * the right field set.
 *
 * Two sizes because the two places it appears want different weights: a compact icon
 * beside a name in a list, and a labelled chip on the community's own page where
 * there is room to say what it means.
 */
export function OfficialBadge({
  verified,
  variant = "icon",
  className,
}: {
  verified?: boolean;
  variant?: "icon" | "chip";
  className?: string;
}) {
  if (!verified) return null;

  if (variant === "chip") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-bold text-brand",
          className,
        )}
      >
        <BadgeCheck className="size-3" aria-hidden />
        Official
      </span>
    );
  }

  return (
    <BadgeCheck
      className={cn("size-4 shrink-0 text-brand", className)}
      // The icon alone carries the meaning, so it needs a name of its own — a
      // decorative tick tells a screen reader nothing.
      role="img"
      aria-label="Official community"
    />
  );
}
