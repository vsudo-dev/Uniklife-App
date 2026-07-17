"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  CalendarDays,
  Clock,
  Globe,
  MapPin,
  Ticket,
  Users,
} from "lucide-react";
import { btn } from "@/components/ui/button";
import { RegisterButton } from "@/components/actions/buttons";
import { eventPath } from "@/lib/events";
import type { EventItem } from "@/lib/mock";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

function DateBadge({
  event,
  size = "md",
}: {
  event: EventItem;
  size?: "sm" | "md";
}) {
  const large = size === "md";
  return (
    <span
      className={cn(
        "flex shrink-0 flex-col items-center justify-center rounded-[12px] leading-none",
        "bg-events/10 text-events",
        large ? "size-12" : "size-10",
      )}
    >
      <span
        className={cn(
          "font-extrabold tabular-nums tracking-tight",
          large ? "text-[15px]" : "text-[13px]",
        )}
      >
        {event.day || "—"}
      </span>
      <span className="mt-0.5 text-[9px] font-bold tracking-[0.06em] text-events/80 uppercase">
        {event.month || "—"}
      </span>
    </span>
  );
}

function MetaChip({
  icon: Icon,
  label,
}: {
  icon: typeof Users;
  label: string;
}) {
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-card-2 px-2 py-0.5 text-[11px] font-semibold text-ink-2">
      <Icon className="size-3 shrink-0 text-ink-3" strokeWidth={2} />
      <span className="min-w-0 truncate">{label}</span>
    </span>
  );
}

/* `compact` for the insights rail, `full` for the events grid, `featured` for spotlight. */
export function EventCard({
  event,
  variant = "full",
  index = 0,
}: {
  event: EventItem;
  variant?: "full" | "compact" | "featured";
  index?: number;
}) {
  const href = eventPath(event);
  const isRegistered = useStore((s) => !!s.registered[event.id]);
  const live = useStore((s) => s.events.find((e) => e.id === event.id) ?? event);
  const online = live.mode === "Online";
  const place = online ? "Online" : live.city || "In person";

  if (variant === "compact") {
    return (
      <Link
        href={href}
        className="group flex min-w-0 items-center gap-2.5 rounded-[12px] px-1 py-1 transition hover:bg-card-2"
      >
        <DateBadge event={live} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-left text-[13px] font-semibold leading-snug text-ink group-hover:text-events">
            {live.title}
          </span>
          <span className="mt-0.5 flex min-w-0 items-center gap-1 text-left text-[11px] leading-snug text-ink-3">
            {online ? (
              <Globe className="size-3 shrink-0" />
            ) : (
              <MapPin className="size-3 shrink-0" />
            )}
            <span className="min-w-0 truncate">
              {place} · {live.attendees} going
            </span>
          </span>
        </span>
      </Link>
    );
  }

  if (variant === "featured") {
    return (
      <article
        className={cn(
          "overflow-hidden rounded-[18px] border border-line bg-card shadow-soft",
          isRegistered && "ring-1 ring-events/25",
        )}
      >
        {/* Cover */}
        <div className="relative h-32 overflow-hidden sm:h-36">
          {live.coverUrl ? (
            <div
              className="absolute inset-0 bg-cover bg-center"
              style={{ backgroundImage: `url(${live.coverUrl})` }}
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-events/25 via-events/10 to-card-2" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-card via-card/40 to-transparent" />
          <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-events px-2.5 py-1 text-[10px] font-bold tracking-wide text-white">
              Up next
            </span>
            {live.category ? (
              <span className="rounded-full bg-card/95 px-2.5 py-1 text-[10px] font-semibold text-ink-2 shadow-soft">
                {live.category}
              </span>
            ) : null}
            {isRegistered ? (
              <span className="rounded-full bg-success px-2.5 py-1 text-[10px] font-bold text-white">
                Going
              </span>
            ) : null}
          </div>
        </div>

        {/* Body — all text left-aligned on solid surface (no white-on-photo) */}
        <div className="space-y-3 p-4">
          <div className="flex min-w-0 items-start gap-3">
            {live.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={live.logoUrl}
                alt=""
                className="size-12 shrink-0 rounded-[12px] object-cover ring-1 ring-line"
              />
            ) : (
              <DateBadge event={live} size="md" />
            )}
            <div className="min-w-0 flex-1 text-left">
              <Link
                href={href}
                className="block text-[15px] font-bold leading-snug tracking-tight text-ink hover:text-events sm:text-[16px]"
              >
                {live.title}
              </Link>
              <p className="mt-0.5 truncate text-[12px] leading-snug text-ink-3">
                by {live.host}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <MetaChip icon={online ? Globe : MapPin} label={place} />
            <MetaChip icon={Users} label={`${live.attendees} going`} />
            {live.time ? <MetaChip icon={Clock} label={live.time} /> : null}
            {live.price ? <MetaChip icon={Ticket} label={live.price} /> : null}
          </div>

          {(live.venue || live.time) && (
            <p className="flex min-w-0 items-start gap-1.5 text-left text-[12px] leading-snug text-ink-3">
              <CalendarDays className="mt-0.5 size-3.5 shrink-0 text-ink-3" />
              <span className="min-w-0 break-words">
                {[live.time, live.venue].filter(Boolean).join(" · ")}
              </span>
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <div className="min-w-0 flex-1">
              <RegisterButton id={live.id} full />
            </div>
            <Link href={href} className={btn("outline", "sm", "shrink-0")}>
              Details
              <ArrowUpRight className="size-3.5" />
            </Link>
          </div>
        </div>
      </article>
    );
  }

  /* Full grid card */
  return (
    <article
      style={{ animationDelay: `${Math.min(index, 8) * 0.03}s` }}
      className={cn(
        "ub-ev-rise flex h-full min-w-0 flex-col overflow-hidden rounded-[16px] border border-line bg-card shadow-soft",
        "transition hover:border-events/30 hover:shadow-lift",
        isRegistered && "ring-1 ring-events/20",
      )}
    >
      {/* Optional cover strip */}
      <div className="relative h-20 shrink-0 overflow-hidden bg-gradient-to-br from-events/15 via-card-2 to-card">
        {live.coverUrl ? (
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: `url(${live.coverUrl})` }}
          />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-t from-card to-transparent" />
        <div className="absolute top-2 left-2 flex flex-wrap gap-1">
          {live.category ? (
            <span className="rounded-full bg-card px-2 py-0.5 text-[10px] font-bold text-events shadow-soft ring-1 ring-line">
              {live.category}
            </span>
          ) : null}
          {isRegistered ? (
            <span className="rounded-full bg-success px-2 py-0.5 text-[10px] font-bold text-white shadow-soft">
              Going
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2.5 p-3.5 pt-2">
        <div className="flex min-w-0 items-start gap-2.5">
          {live.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={live.logoUrl}
              alt=""
              className="-mt-6 size-11 shrink-0 rounded-[12px] object-cover shadow-soft ring-2 ring-card"
            />
          ) : (
            <span className="-mt-6 shrink-0 shadow-soft ring-2 ring-card rounded-[12px]">
              <DateBadge event={live} size="md" />
            </span>
          )}
          <div className="min-w-0 flex-1 pt-0.5 text-left">
            <Link
              href={href}
              className="line-clamp-2 text-[13.5px] font-bold leading-snug tracking-tight text-ink hover:text-events"
            >
              {live.title}
            </Link>
            <p className="mt-0.5 truncate text-[11px] leading-snug text-ink-3">
              by {live.host}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <MetaChip icon={online ? Globe : MapPin} label={place} />
          <MetaChip icon={Users} label={`${live.attendees} going`} />
          {live.price ? <MetaChip icon={Ticket} label={live.price} /> : null}
        </div>

        {(live.time || live.venue) && (
          <p className="flex min-w-0 items-start gap-1 text-left text-[11px] leading-snug text-ink-3">
            <CalendarDays className="mt-0.5 size-3 shrink-0" />
            <span className="min-w-0 line-clamp-2">
              {[live.time, live.venue].filter(Boolean).join(" · ")}
            </span>
          </p>
        )}

        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
          <div className="min-w-0 flex-1">
            <RegisterButton id={live.id} full />
          </div>
          <Link href={href} className={btn("outline", "sm", "shrink-0")}>
            Details
          </Link>
        </div>
      </div>
    </article>
  );
}
