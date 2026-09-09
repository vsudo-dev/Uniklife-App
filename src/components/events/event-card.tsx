"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  CalendarDays,
  Globe,
  MapPin,
  Ticket,
  Users,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { RegisterButton } from "@/components/actions/buttons";
import { EventCountdownChip } from "@/components/events/event-countdown";
import { eventDateParts, eventPath, formatEventWhenShort } from "@/lib/events";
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
  const parts = eventDateParts(event);
  return (
    <span
      className={cn(
        "flex shrink-0 flex-col items-center justify-center rounded-[12px] leading-none",
        // Opaque tint (not bg-events/10) so the badge stays legible when a
        // grid card pulls it up over the cover photo via -mt-5.
        "bg-[color-mix(in_srgb,var(--color-events)_12%,var(--color-card))] text-events",
        large ? "size-12" : "size-10",
      )}
    >
      <span
        className={cn(
          "font-extrabold tabular-nums tracking-tight",
          large ? "text-[15px]" : "text-[13px]",
        )}
      >
        {parts.day}
      </span>
      <span className="mt-0.5 text-[9px] font-bold tracking-[0.06em] text-events uppercase">
        {parts.month}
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
    <span className="inline-flex max-w-full items-center gap-1 rounded-md border border-line bg-bg px-1.5 py-0.5 text-[10.5px] font-bold text-ink-2">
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
  const isRegistered = useStore((s) => !!s.registered[event.id]);
  const isInterested = useStore((s) => !!s.eventInterested[event.id]);
  const live = useStore((s) => s.events.find((e) => e.id === event.id) ?? event);
  const href = eventPath(live);
  const online = live.mode === "Online";
  const place = online ? "Online" : live.city || "In person";
  const title = live.title || "Untitled event";
  const host = live.host || "Host";
  const whenShort = formatEventWhenShort(live);

  if (variant === "compact") {
    return (
      <Link
        href={href}
        className="group flex min-w-0 items-center gap-2.5 rounded-xl px-1 py-1.5 transition hover:bg-card-2"
      >
        <DateBadge event={live} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-left text-[13px] font-semibold leading-snug text-ink group-hover:text-events">
            {title}
          </span>
          <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-left text-[11px] leading-snug text-ink-3">
            <span className="min-w-0 truncate">{whenShort}</span>
            <EventCountdownChip startsAt={live.startsAt} />
          </span>
        </span>
      </Link>
    );
  }

  if (variant === "featured") {
    return (
      <article
        className={cn(
          "flex flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-soft transition hover:shadow-lift",
          isRegistered && "ring-1 ring-events/25",
        )}
      >
        <div className="relative h-28 overflow-hidden sm:h-32">
          {live.coverUrl ? (
            <div
              className="absolute inset-0 bg-cover bg-center"
              style={{ backgroundImage: `url(${live.coverUrl})` }}
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-events/25 via-events/10 to-card-2" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-card via-card/50 to-transparent" />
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
            ) : isInterested ? (
              <span className="rounded-full bg-events/90 px-2.5 py-1 text-[10px] font-bold text-white">
                Interested
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-3 p-4">
          <div className="flex min-w-0 items-start gap-3">
            {live.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={live.logoUrl}
                alt=""
                className="size-12 shrink-0 rounded-xl object-cover ring-1 ring-line"
              />
            ) : (
              <DateBadge event={live} size="md" />
            )}
            <div className="min-w-0 flex-1">
              <Link
                href={href}
                className="block text-[15px] font-extrabold leading-snug tracking-tight text-ink hover:text-events sm:text-[16px]"
              >
                {title}
              </Link>
              <p className="mt-0.5 truncate text-[12px] font-medium text-ink-3">by {host}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <MetaChip icon={CalendarDays} label={whenShort} />
            <MetaChip icon={online ? Globe : MapPin} label={place} />
            <MetaChip icon={Users} label={`${live.attendees || "0"} going`} />
            {live.price ? <MetaChip icon={Ticket} label={live.price} /> : null}
            <EventCountdownChip startsAt={live.startsAt} />
          </div>

          {live.venue ? (
            <p className="flex min-w-0 items-start gap-1.5 text-[12px] leading-snug text-ink-3">
              <MapPin className="mt-0.5 size-3.5 shrink-0" />
              <span className="min-w-0 line-clamp-2">{live.venue}</span>
            </p>
          ) : null}

          <div className="mt-auto flex items-center gap-2 pt-0.5">
            <div className="min-w-0 flex-1">
              {live.id ? <RegisterButton id={live.id} compact /> : null}
            </div>
            <Link href={href} className={btn("outline", "sm", "min-h-9 shrink-0")}>
              Details
              <ArrowUpRight className="size-3.5" />
            </Link>
          </div>
        </div>
      </article>
    );
  }

  /* Full grid card — equal height, compact RSVP, no action wrap mess */
  return (
    <article
      style={{ animationDelay: `${Math.min(index, 8) * 0.03}s` }}
      className={cn(
        "ub-ev-rise flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-soft",
        "transition hover:border-events/30 hover:shadow-lift",
        isRegistered && "ring-1 ring-events/20",
      )}
    >
      <div className="relative h-[4.5rem] shrink-0 overflow-hidden bg-gradient-to-br from-events/15 via-card-2 to-card sm:h-20">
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
          ) : isInterested ? (
            <span className="rounded-full bg-events px-2 py-0.5 text-[10px] font-bold text-white shadow-soft">
              Interested
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2.5 p-3.5 pt-2">
        {/* relative z-10 so the -mt-5 date badge paints above the cover's
           positioned `from-card` gradient instead of being covered by it. */}
        <div className="relative z-10 flex min-w-0 items-start gap-2.5">
          {live.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={live.logoUrl}
              alt=""
              className="-mt-5 size-11 shrink-0 rounded-xl object-cover shadow-soft ring-2 ring-card"
            />
          ) : (
            <span className="-mt-5 shrink-0 rounded-xl shadow-soft ring-2 ring-card">
              <DateBadge event={live} size="md" />
            </span>
          )}
          <div className="min-w-0 flex-1 pt-0.5">
            <Link
              href={href}
              className="line-clamp-2 text-[13.5px] font-extrabold leading-snug tracking-tight text-ink hover:text-events"
            >
              {title}
            </Link>
            <p className="mt-0.5 truncate text-[11px] font-medium text-ink-3">by {host}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <MetaChip icon={CalendarDays} label={whenShort} />
          <MetaChip icon={online ? Globe : MapPin} label={place} />
          <MetaChip icon={Users} label={`${live.attendees || "0"} going`} />
          {live.price ? <MetaChip icon={Ticket} label={live.price} /> : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <EventCountdownChip startsAt={live.startsAt} />
          {live.venue ? (
            <p className="flex min-w-0 items-center gap-1 text-[11px] leading-snug text-ink-3">
              <MapPin className="size-3 shrink-0" />
              <span className="min-w-0 truncate">{live.venue}</span>
            </p>
          ) : null}
        </div>

        <div className="mt-auto flex items-center gap-2 pt-1">
          <div className="min-w-0 flex-1">
            {live.id ? <RegisterButton id={live.id} compact /> : null}
          </div>
          <Link href={href} className={btn("outline", "sm", "min-h-9 shrink-0")}>
            Details
          </Link>
        </div>
      </div>
    </article>
  );
}
