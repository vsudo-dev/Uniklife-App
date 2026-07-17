"use client";

import Link from "next/link";
import {
  Building2,
  ExternalLink,
  MapPin,
  Phone,
  ShieldCheck,
  Video,
  X,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { TrustScore, Verified } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import type { Person } from "@/lib/mock";
import { profilePath } from "@/lib/profiles";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";

type Props = {
  person: Person;
  online?: boolean;
  onClose?: () => void;
  /**
   * Layout mode:
   * - "rail"     → permanent column inside the messages grid (xl+)
   * - "drawer"   → overlay sheet on < xl when user opens profile
   * - "inline"   → fill parent (floating chat popout)
   */
  mode?: "rail" | "drawer" | "inline";
};

/**
 * Contact context panel — glass rail matching the modern messages shell.
 */
export function ChatProfilePanel({
  person,
  online,
  onClose,
  mode = "rail",
}: Props) {
  const body = (
    <>
      <div className="flex shrink-0 items-center justify-between border-b border-line/80 px-4 py-3">
        <p className="text-[10.5px] font-semibold tracking-[0.08em] text-ink-3 uppercase">
          Profile
        </p>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="inline-flex size-8 items-center justify-center rounded-[10px] text-ink-2 transition hover:bg-card-2 hover:text-ink"
          >
            <X className="size-4" strokeWidth={2} />
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
        <div className="flex flex-col items-center px-5 pt-6 pb-4 text-center">
          <span className="relative">
            <span className="absolute -inset-1 rounded-full bg-gradient-to-br from-msg/20 to-brand/15 blur-sm" aria-hidden />
            <Avatar name={person.name} src={person.avatarUrl} size={76} />
            {online && (
              <span className="absolute right-1 bottom-1 size-3.5 rounded-full bg-success ring-[3px] ring-[var(--msg-rail-bg,var(--card))]" />
            )}
          </span>
          <div className="mt-3.5 flex max-w-full items-center justify-center gap-1.5 px-2">
            <h2 className="truncate text-[15px] font-bold tracking-tight">{person.name}</h2>
            {person.verified && <Verified className="size-4 shrink-0" />}
          </div>
          <p className="mt-1 line-clamp-2 px-2 text-[12px] text-ink-3">
            {person.role}
            {person.company ? ` · ${person.company}` : ""}
          </p>
          {person.trust != null && (
            <div className="mt-2.5">
              <TrustScore score={person.trust} />
            </div>
          )}
          <p
            className={cn(
              "mt-2 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
              online ? "bg-success/10 text-success" : "bg-card-2 text-ink-3",
            )}
          >
            {online ? "Online now" : "Active recently"}
          </p>
        </div>

        <div className="flex gap-2 px-4">
          <button
            type="button"
            onClick={() => toast("Calling…", "info")}
            className={btn("outline", "sm", "flex-1")}
          >
            <Phone className="size-3.5" /> Call
          </button>
          <button
            type="button"
            onClick={() => toast("Starting video…", "info")}
            className={btn("outline", "sm", "flex-1")}
          >
            <Video className="size-3.5" /> Video
          </button>
        </div>

        <div className="mt-4 space-y-0.5 border-t border-line/80 px-3 py-3">
          <Row icon={Building2} label="Company" value={person.company || "—"} />
          <Row icon={MapPin} label="Location" value={person.city || "—"} />
          <Row
            icon={ShieldCheck}
            label="Trust"
            value={person.trust != null ? `${person.trust}/100` : "—"}
          />
        </div>
      </div>

      <div className="shrink-0 border-t border-line/80 p-4">
        <Link
          href={profilePath({
            id: person.id,
            handle: person.handle,
            name: person.name,
          })}
          className={btn("soft", "sm", "w-full")}
        >
          View full profile <ExternalLink className="size-3.5" />
        </Link>
      </div>
    </>
  );

  if (mode === "drawer") {
    return (
      <div className="fixed inset-0 z-40 flex justify-end xl:hidden" role="dialog" aria-modal="true" aria-label="Contact profile">
        <button
          type="button"
          aria-label="Close profile"
          className="absolute inset-0 bg-overlay/60 backdrop-blur-[2px]"
          onClick={onClose}
        />
        <aside
          className={cn(
            "ub-msg-rail relative flex h-full w-full max-w-[320px] flex-col border-l border-line shadow-lift",
            "animate-[rise_0.16s_var(--ease-emphasized)_both]",
          )}
        >
          {body}
        </aside>
      </div>
    );
  }

  if (mode === "inline") {
    return (
      <aside
        className="ub-msg-rail flex h-full min-h-0 w-full flex-col bg-card"
        role="dialog"
        aria-label="Contact profile"
      >
        {body}
      </aside>
    );
  }

  return (
    <aside className="ub-msg-rail flex h-full min-h-0 w-[280px] shrink-0 flex-col border-l border-line/80">
      {body}
    </aside>
  );
}

function Row({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Building2;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-2.5 rounded-[12px] px-2 py-2 transition hover:bg-card-2/60">
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-[9px] bg-card-2 text-ink-3">
        <Icon className="size-3.5" strokeWidth={1.9} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-semibold tracking-[0.06em] text-ink-3 uppercase">{label}</p>
        <p className="truncate text-[13px] font-medium text-ink" title={value}>
          {value}
        </p>
      </div>
    </div>
  );
}
