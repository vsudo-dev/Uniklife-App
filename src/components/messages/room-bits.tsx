"use client";

/**
 * Small marks shared by the inbox, the thread header and the members panel.
 *
 * They exist so "this is a channel" and "this is the SIP cohort" look the same
 * everywhere they appear — a badge that changes shape between two screens is a
 * badge people stop reading.
 */

import { Crown, Megaphone, ShieldCheck, Users } from "@/components/ui/icons";
import { journeyStage, type JourneyKey } from "@/lib/uniklife";
import type { ConvKind, ConvRole } from "@/lib/chat";
import { cn } from "@/lib/utils";

/**
 * The cohort a group serves.
 *
 * Colour comes from `@/lib/uniklife`, the one place the five stages are
 * defined — the profile journey rail and the admin table read the same value,
 * so BOSS is the same slate everywhere it is named.
 */
export function ProgrammeBadge({
  programme,
  className,
}: {
  programme: JourneyKey;
  className?: string;
}) {
  const stage = journeyStage(programme);
  if (!stage) return null;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-md px-1.5 py-[1px] text-[9.5px] font-extrabold tracking-[0.08em] uppercase",
        className,
      )}
      style={{
        color: stage.color,
        backgroundColor: `color-mix(in srgb, ${stage.color} 12%, transparent)`,
      }}
      title={`${stage.code} programme`}
    >
      {stage.code}
    </span>
  );
}

/** Group or channel, said plainly. */
export function KindPill({ kind, className }: { kind: ConvKind; className?: string }) {
  if (kind === "direct") return null;
  const channel = kind === "channel";
  const Icon = channel ? Megaphone : Users;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-[1px] text-[10px] font-bold",
        channel ? "bg-events/10 text-events" : "bg-community/10 text-community",
        className,
      )}
    >
      <Icon className="size-2.5" strokeWidth={2.2} />
      {channel ? "Channel" : "Group"}
    </span>
  );
}

/** Owner and admin are worth naming; "member" is the default and says nothing. */
export function RoleBadge({ role, className }: { role: ConvRole; className?: string }) {
  if (role === "member") return null;
  const owner = role === "owner";
  const Icon = owner ? Crown : ShieldCheck;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-[1px] text-[10px] font-bold",
        owner ? "bg-gold/12 text-gold" : "bg-brand/10 text-brand",
        className,
      )}
    >
      <Icon className="size-2.5" strokeWidth={2.2} />
      {owner ? "Owner" : "Admin"}
    </span>
  );
}
