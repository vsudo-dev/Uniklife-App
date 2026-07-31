"use client";

/**
 * Link cards under an answer.
 *
 * When a question is about the platform — "who makes packaging in Hyderabad",
 * "any open requirements in textiles" — the gateway matches real listings and
 * returns them alongside the reply. They are rendered here as cards with a
 * button to the page, so the answer ends somewhere you can act instead of with
 * a name you then have to go and search for.
 *
 * The hrefs come from the same query that grounded the answer, never from the
 * model: a link a model writes is a link that can 404.
 */

import {
  Building2,
  CalendarDays,
  ClipboardList,
  ExternalLink,
  GraduationCap,
  Package,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { AiRef } from "@/lib/ai-history";
import { cn } from "@/lib/utils";
import { FastLink } from "@/components/layout/nav-progress";

const META: Record<
  AiRef["type"],
  { label: string; icon: LucideIcon; text: string; ring: string; tint: string }
> = {
  business: {
    label: "Business",
    icon: Building2,
    text: "text-brand",
    ring: "hover:border-brand/40",
    tint: "bg-brand/10",
  },
  product: {
    label: "Product",
    icon: Package,
    text: "text-market",
    ring: "hover:border-market/40",
    tint: "bg-market/10",
  },
  rfq: {
    label: "Requirement",
    icon: ClipboardList,
    text: "text-market",
    ring: "hover:border-market/40",
    tint: "bg-market/10",
  },
  event: {
    label: "Event",
    icon: CalendarDays,
    text: "text-events",
    ring: "hover:border-events/40",
    tint: "bg-events/10",
  },
  course: {
    label: "Course",
    icon: GraduationCap,
    text: "text-learn",
    ring: "hover:border-learn/40",
    tint: "bg-learn/10",
  },
  community: {
    label: "Community",
    icon: Users,
    text: "text-community",
    ring: "hover:border-community/40",
    tint: "bg-community/10",
  },
};

/**
 * Chips, not cards.
 *
 * These sit at the end of an answer, so they have to read as "here are the
 * things I mentioned — tap one", not as a second block of content competing
 * with the reply. A row of pills does that in a fraction of the height: icon
 * for the kind, the name, and the detail only where it fits.
 */
export function AiRefs({ refs }: { refs: AiRef[] }) {
  if (!refs?.length) return null;
  return (
    <div className="mt-3">
      <p className="mb-1.5 text-[10px] font-bold tracking-[0.12em] text-ink-3 uppercase">
        From Unikbiz
      </p>
      <div className="flex flex-wrap gap-1.5">
        {refs.map((r, i) => {
          const m = META[r.type] ?? META.business;
          const Icon = m.icon;
          return (
            <FastLink
              key={`${r.href}-${i}`}
              href={r.href}
              title={r.subtitle ? `${r.title} — ${r.subtitle}` : r.title}
              className={cn(
                "group inline-flex max-w-full items-center gap-1.5 rounded-full border border-line",
                "bg-card py-1 pr-2.5 pl-1 text-[12px] font-semibold text-ink",
                "transition-colors hover:bg-card-2",
                m.ring,
              )}
            >
              <span
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center rounded-full",
                  m.tint,
                  m.text,
                )}
              >
                <Icon className="size-3" strokeWidth={2.4} />
              </span>
              <span className="truncate">{r.title}</span>
              {r.subtitle ? (
                <span className="hidden max-w-[10rem] truncate text-[11px] font-medium text-ink-3 sm:inline">
                  · {r.subtitle}
                </span>
              ) : null}
              <ExternalLink className="size-3 shrink-0 text-ink-3 transition-colors group-hover:text-ink" />
            </FastLink>
          );
        })}
      </div>
    </div>
  );
}
