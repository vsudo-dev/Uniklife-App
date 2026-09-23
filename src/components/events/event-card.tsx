"use client";

import Link from "next/link";
import { Globe, MapPin, Users } from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { eventDateParts, eventPath, formatEventWhenShort, getEventCountdown } from "@/lib/events";
import type { EventItem } from "@/lib/mock";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

/**
 * One event, three places it appears.
 *
 *   row      the events timeline — date lives in the day header to the left,
 *            so the card carries only the time. Square cover on the right,
 *            the way a calendar entry has always looked.
 *   compact  the home rail — one line, date badge, nothing else.
 *   full     a grid card, used where events sit beside other content (a
 *            community's page).
 *
 * There used to be a `featured` hero variant. It made the first event on the
 * page three times the size of the second for no reason a reader could name,
 * and pushed the actual list below the fold.
 */

function DateBadge({ event, size = "md" }: { event: EventItem; size?: "sm" | "md" }) {
  const parts = eventDateParts(event);
  const large = size === "md";
  return (
    <span
      className={cn(
        "flex shrink-0 flex-col items-center justify-center rounded-[12px] leading-none",
        "bg-[color-mix(in_srgb,var(--color-events)_12%,var(--color-card))] text-events",
        large ? "size-12" : "size-10",
      )}
    >
      <span className={cn("font-extrabold tabular-nums tracking-tight", large ? "text-[15px]" : "text-[13px]")}>
        {parts.day}
      </span>
      <span className="mt-0.5 text-[9px] font-bold tracking-[0.06em] uppercase">{parts.month}</span>
    </span>
  );
}

function StatusChips({ live, going, interested }: { live: boolean; going: boolean; interested: boolean }) {
  if (!live && !going && !interested) return null;
  return (
    <span className="flex flex-wrap items-center gap-1">
      {live ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-success/12 px-2 py-0.5 text-[10.5px] font-bold text-success">
          <span className="size-1.5 rounded-full bg-success" /> Live
        </span>
      ) : null}
      {going ? (
        <span className="rounded-full bg-events/12 px-2 py-0.5 text-[10.5px] font-bold text-events">Going</span>
      ) : interested ? (
        <span className="rounded-full bg-card-2 px-2 py-0.5 text-[10.5px] font-bold text-ink-2">Interested</span>
      ) : null}
    </span>
  );
}

export function EventCard({
  event,
  variant = "full",
  index = 0,
}: {
  event: EventItem;
  variant?: "row" | "compact" | "full";
  index?: number;
}) {
  const isRegistered = useStore((s) => !!s.registered[event.id]);
  const isInterested = useStore((s) => !!s.eventInterested[event.id]);
  const live = useStore((s) => s.events.find((e) => e.id === event.id) ?? event);
  const href = eventPath(live);
  const online = live.mode === "Online";
  const place = online ? "Online" : [live.venue, live.city].filter(Boolean).join(", ") || "In person";
  const title = live.title || "Untitled event";
  const host = live.host || "Host";
  const countdown = getEventCountdown(live.startsAt);
  const ended = countdown.status === "ended";
  const goingCount = live.attendeeCount ?? Number(String(live.attendees || "0").replace(/,/g, "")) ?? 0;

  if (variant === "compact") {
    return (
      <Link href={href} className="group flex min-w-0 items-center gap-2.5 rounded-xl px-1 py-1.5 transition hover:bg-card-2">
        <DateBadge event={live} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold leading-snug text-ink group-hover:text-events">{title}</span>
          <span className="mt-0.5 block truncate text-[11px] leading-snug text-ink-3">{formatEventWhenShort(live)}</span>
        </span>
      </Link>
    );
  }

  if (variant === "row") {
    return (
      <Link
        href={href}
        aria-label={`Open ${title}`}
        className={cn(
          "group flex min-w-0 gap-3 rounded-[18px] border border-line bg-card p-3 shadow-soft transition",
          "hover:border-events/30 hover:shadow-lift sm:gap-4 sm:p-4",
          ended && "opacity-75 hover:opacity-100",
        )}
      >
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-semibold text-ink-3">
            {live.time || (countdown.status === "tba" ? "Time to be announced" : "")}
          </p>
          <h3 className="mt-0.5 line-clamp-2 text-[16px] font-extrabold leading-snug tracking-tight text-ink group-hover:text-events sm:text-[17px]">
            {title}
          </h3>
          <p className="mt-1.5 flex min-w-0 items-center gap-1.5 text-[12.5px] text-ink-2">
            <Avatar name={host} src={live.logoUrl || undefined} size={18} shape={live.logoUrl ? "squircle" : "circle"} />
            <span className="truncate">By {host}</span>
          </p>
          <p className="mt-1 flex min-w-0 items-center gap-1.5 text-[12.5px] text-ink-3">
            {online ? <Globe className="size-3.5 shrink-0" /> : <MapPin className="size-3.5 shrink-0" />}
            <span className="truncate">{place}</span>
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {goingCount > 0 ? (
              <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-ink-2">
                <Users className="size-3.5 text-events" />
                {goingCount.toLocaleString("en-IN")} going
              </span>
            ) : null}
            <StatusChips live={countdown.status === "live"} going={isRegistered} interested={isInterested} />
          </div>
        </div>

        <div className="relative size-[88px] shrink-0 overflow-hidden rounded-[14px] bg-card-2 sm:size-[112px]">
          {live.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={live.coverUrl} alt="" className="size-full object-cover transition duration-500 group-hover:scale-[1.04]" />
          ) : (
            <div className="grid size-full place-items-center bg-gradient-to-br from-events/25 via-events/10 to-card-2">
              <DateBadge event={live} size="md" />
            </div>
          )}
        </div>
      </Link>
    );
  }

  return (
    <Link
      href={href}
      aria-label={`Open ${title}`}
      style={{ animationDelay: `${Math.min(index, 8) * 0.03}s` }}
      className={cn(
        "ub-ev-rise group flex h-full min-w-0 flex-col overflow-hidden rounded-[20px] border border-line bg-card shadow-soft",
        "transition hover:border-events/30 hover:shadow-lift",
        ended && "opacity-80",
      )}
    >
      {/* 16:9, matching the banner spec the event admin states
          (1600x900). This was 16:10, so every correctly-sized banner lost a
          strip off the top and bottom on the card it exists for. */}
      <div className="relative aspect-[16/9] shrink-0 overflow-hidden bg-gradient-to-br from-events/20 via-card-2 to-card">
        {live.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={live.coverUrl} alt="" className="absolute inset-0 size-full object-cover transition duration-500 group-hover:scale-[1.04]" />
        ) : null}
        <div className="absolute top-2.5 left-2.5 rounded-[12px] bg-white shadow-soft">
          <DateBadge event={live} size="md" />
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-1 p-3.5">
        <p className="text-[11.5px] font-semibold text-ink-3">{formatEventWhenShort(live)}</p>
        <h3 className="line-clamp-2 text-[15px] font-extrabold leading-snug tracking-tight text-ink group-hover:text-events">{title}</h3>
        <p className="truncate text-[12px] text-ink-3">By {host}</p>
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1.5">
          <span className="inline-flex min-w-0 items-center gap-1 text-[11.5px] font-semibold text-ink-2">
            {online ? <Globe className="size-3 shrink-0 text-events" /> : <MapPin className="size-3 shrink-0 text-events" />}
            <span className="truncate">{place}</span>
          </span>
          <StatusChips live={countdown.status === "live"} going={isRegistered} interested={isInterested} />
        </div>
      </div>
    </Link>
  );
}
