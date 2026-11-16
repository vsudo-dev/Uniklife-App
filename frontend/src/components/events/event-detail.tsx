"use client";

/**
 * The event page.
 *
 * Laid out the way Luma lays one out, because that layout answers the
 * reader's questions in the order they ask them: what is it (title), when
 * (date block), where (location block), can I go (registration) — then
 * everything else. The cover, the host and who is going sit in a narrow
 * column beside all that; on a phone they stack above it.
 *
 * What is gone from the previous page: the countdown widget (the date block
 * already says when), a "Details" grid that repeated the sidebar, three
 * icon buttons in a row, and an edit/moderate/delete strip. Hosts and staff
 * get one button — Manage — which opens the admin screen where those things
 * live properly.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bookmark,
  CalendarPlus,
  Globe,
  MapPin,
  MessageSquare,
  PenLine,
  Play,
  Share2,
  ShieldAlert,
  BookmarkFilled,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { ShareSheet } from "@/components/feed/share-sheet";
import { MarkdownView } from "@/components/ai/markdown-view";
import { EventRegisterCard } from "@/components/events/event-register-card";
import { checkPermission } from "@/lib/platform-rbac";
import type { EventItem, EventOrgPartner } from "@/lib/mock";
import {
  eventDateParts,
  fetchEventGoingPreview,
  formatEventWeekday,
  type EventGoingPreview,
} from "@/lib/events";
import { galleryItemKind, isExternalVideoUrl } from "@/lib/event-gallery";
import { openViewer, startChatWith, toast, toggleEntityBookmark, useStore, type MediaItem } from "@/lib/store";
import { cn } from "@/lib/utils";

export function EventDetail({ event: eventProp, canonicalPath }: { event: EventItem; canonicalPath?: string }) {
  const router = useRouter();
  const event = useStore((s) => s.events.find((e) => e.id === eventProp.id) ?? eventProp);
  const registered = useStore((s) => !!s.registered[event.id]);
  const authUser = useStore((s) => s.authUser);
  const bookKey = `event:${event.id}`;
  const bookmarked = useStore((s) => !!s.bookmarks[bookKey]);

  const [share, setShare] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [going, setGoing] = useState<EventGoingPreview[]>([]);

  const online = event.mode === "Online";
  const isHost = !!(authUser?.id && event.hostId && authUser.id === event.hostId);
  const suspended = event.adminStatus === "suspended" || event.adminStatus === "rejected";
  const gallery = event.gallery || [];
  const parts = eventDateParts(event);
  const weekday = formatEventWeekday(event);
  const goingCount = event.attendeeCount ?? Number(String(event.attendees || "0").replace(/,/g, "")) ?? 0;

  useEffect(() => {
    let alive = true;
    void checkPermission("events.write", authUser?.id).then((ok) => {
      if (alive) setCanManage(ok || isHost);
    });
    return () => {
      alive = false;
    };
  }, [authUser?.id, isHost]);

  useEffect(() => {
    let alive = true;
    if (!event.id) return;
    void fetchEventGoingPreview(event.id).then((rows) => {
      if (alive) setGoing(rows);
    });
    return () => {
      alive = false;
    };
  }, [event.id, event.attendeeCount, registered]);

  function addToCalendar() {
    if (!event.startsAt) return toast("No start time set for this event yet", "info");
    const start = new Date(event.startsAt);
    if (Number.isNaN(start.getTime())) return toast("Invalid event date", "danger");
    const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
    const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const place = online ? "Online" : [event.venue, event.city].filter(Boolean).join(", ");
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "BEGIN:VEVENT",
      `DTSTART:${fmt(start)}`,
      `DTEND:${fmt(end)}`,
      `SUMMARY:${event.title.replace(/\n/g, " ")}`,
      `DESCRIPTION:${(event.about || "").replace(/\n/g, " ").slice(0, 400)}`,
      `LOCATION:${place.replace(/\n/g, " ")}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(event.slug || event.id).slice(0, 40)}.ics`;
    a.click();
    URL.revokeObjectURL(url);
    toast("Added to your calendar file", "success");
  }

  function openGallery(index: number) {
    const item = gallery[index];
    if (item && galleryItemKind(item) === "video" && isExternalVideoUrl(item.url)) {
      window.open(item.url, "_blank", "noopener,noreferrer");
      return;
    }
    const items: MediaItem[] = gallery.map((g, i) => ({
      id: `ev-g-${i}`,
      kind: galleryItemKind(g) === "video" ? "video" : "image",
      url: g.url,
      thumb: g.thumb,
      label: g.label || `${event.title} · ${i + 1}`,
      grad: "from-events/20 to-brand/15",
    }));
    openViewer(items, index);
  }

  const goingNames = going.slice(0, 2).map((g) => g.name.split(" ")[0]);
  const goingLine =
    goingCount === 0
      ? ""
      : goingNames.length === 0
        ? `${goingCount.toLocaleString("en-IN")} going`
        : goingCount > goingNames.length
          ? `${goingNames.join(", ")} and ${(goingCount - goingNames.length).toLocaleString("en-IN")} other${goingCount - goingNames.length === 1 ? "" : "s"}`
          : goingNames.join(" and ");

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 text-left">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => router.push("/events")}
          className="inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-[12.5px] font-bold text-ink-2 transition hover:bg-card-2 hover:text-ink"
        >
          <ArrowLeft className="size-3.5" />
          Events
        </button>
        {canManage ? (
          <Link href={`/admin/events?event=${encodeURIComponent(event.id)}`} className={btn("soft", "sm")}>
            <PenLine className="size-3.5" />
            Manage
          </Link>
        ) : null}
      </div>

      {suspended ? (
        <div className="flex items-start gap-2.5 rounded-[14px] border border-danger/25 bg-danger/5 px-3.5 py-3">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-danger" />
          <div className="min-w-0">
            <p className="text-[13px] font-bold text-danger">
              {event.adminStatus === "rejected" ? "Not approved" : "Suspended"}
            </p>
            <p className="mt-0.5 text-[12px] leading-relaxed text-ink-3">
              {event.adminNote || "This event is hidden from members while it is reviewed."}
            </p>
          </div>
        </div>
      ) : null}

      <div className="grid items-start gap-5 lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-8">
        {/* ── Left: cover, host, who's going ─────────────────────────────── */}
        <aside className="space-y-4 lg:sticky lg:top-[calc(var(--topbar-h)+1rem)]">
          {/* Was 16:10, and `lg:aspect-square` on desktop — a 16:9 banner in
              a 1:1 box loses about 44% of its width, so anything composed near
              the left or right edge simply vanished on the page the banner is
              most likely to be seen on. */}
          <div className="relative aspect-[16/9] overflow-hidden rounded-[20px] border border-line bg-card-2 shadow-soft">
            {event.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={event.coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
            ) : (
              <div className="absolute inset-0 grid place-items-center bg-gradient-to-br from-events/30 via-events/10 to-card-2">
                <span className="flex flex-col items-center text-events">
                  <span className="text-4xl font-extrabold tabular-nums leading-none">{parts.day}</span>
                  <span className="mt-1 text-[12px] font-bold tracking-[0.1em] uppercase">{parts.month}</span>
                </span>
              </div>
            )}
          </div>

          <div className="space-y-3 rounded-[18px] border border-line bg-card p-3.5">
            <p className="text-[11px] font-bold tracking-[0.06em] text-ink-3 uppercase">Hosted by</p>
            <div className="flex items-center gap-2.5">
              <Avatar
                name={event.host}
                src={event.logoUrl || undefined}
                size={36}
                shape={event.logoUrl ? "squircle" : "circle"}
              />
              <p className="min-w-0 flex-1 truncate text-[14px] font-bold text-ink">
                {event.host}
                {isHost ? <span className="font-medium text-ink-3"> (you)</span> : null}
              </p>
              {!isHost && event.hostId ? (
                <button
                  type="button"
                  onClick={() => {
                    startChatWith(event.host);
                    router.push("/messages");
                  }}
                  className="grid size-8 place-items-center rounded-full text-ink-3 transition hover:bg-card-2 hover:text-ink"
                  aria-label="Message the host"
                  title="Message the host"
                >
                  <MessageSquare className="size-4" />
                </button>
              ) : null}
            </div>
          </div>

          {goingCount > 0 ? (
            <div className="space-y-2 rounded-[18px] border border-line bg-card p-3.5">
              <p className="text-[11px] font-bold tracking-[0.06em] text-ink-3 uppercase">
                {goingCount.toLocaleString("en-IN")} going
              </p>
              <div className="flex items-center gap-2.5">
                {going.length > 0 ? (
                  <div className="flex -space-x-2">
                    {going.slice(0, 6).map((g) => (
                      <span key={g.userId} className="rounded-full ring-2 ring-card">
                        <Avatar name={g.name} src={g.avatarUrl} size={28} />
                      </span>
                    ))}
                  </div>
                ) : null}
                <p className="min-w-0 text-[12.5px] leading-snug text-ink-2">{goingLine}</p>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-x-4 gap-y-1.5 px-1 text-[12.5px] font-semibold text-ink-3">
            <button type="button" onClick={() => setShare(true)} className="inline-flex items-center gap-1.5 hover:text-ink">
              <Share2 className="size-3.5" /> Share
            </button>
            <button type="button" onClick={addToCalendar} className="inline-flex items-center gap-1.5 hover:text-ink">
              <CalendarPlus className="size-3.5" /> Add to calendar
            </button>
            <button
              type="button"
              onClick={() => toggleEntityBookmark(bookKey)}
              className={cn("inline-flex items-center gap-1.5 hover:text-ink", bookmarked && "text-events")}
            >
              {bookmarked ? <BookmarkFilled className="size-3.5" /> : <Bookmark className="size-3.5" />} {bookmarked ? "Saved" : "Save"}
            </button>
          </div>
        </aside>

        {/* ── Right: the event ───────────────────────────────────────────── */}
        <div className="min-w-0 space-y-5">
          <h1 className="text-[1.75rem] font-extrabold leading-[1.15] tracking-tight text-ink sm:text-[2.25rem]">
            {event.title}
          </h1>

          <div className="space-y-3">
            <div className="flex items-start gap-3">
              <span className="flex size-12 shrink-0 flex-col overflow-hidden rounded-[12px] border border-line bg-card text-center">
                <span className="bg-card-2 py-0.5 text-[9px] font-bold tracking-[0.08em] text-ink-3 uppercase">
                  {parts.month || "TBA"}
                </span>
                <span className="flex-1 py-0.5 text-[17px] font-extrabold tabular-nums leading-none text-ink">
                  {parts.day}
                </span>
              </span>
              <div className="min-w-0 pt-0.5">
                <p className="text-[15px] font-bold text-ink">
                  {weekday ? `${weekday}, ` : ""}
                  {parts.day !== "—" ? `${parts.day} ${parts.month}` : "Date to be announced"}
                </p>
                <p className="text-[13px] text-ink-3">
                  {event.time ? `${event.time}${event.timezone ? ` ${event.timezone}` : ""}` : "Time to be announced"}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <span className="grid size-12 shrink-0 place-items-center rounded-[12px] border border-line bg-card text-events">
                {online ? <Globe className="size-5" /> : <MapPin className="size-5" />}
              </span>
              <div className="min-w-0 pt-0.5">
                <p className="text-[15px] font-bold text-ink">
                  {online ? "Online event" : event.venue || event.city || "Venue to be announced"}
                </p>
                <p className="text-[13px] text-ink-3">
                  {online
                    ? "The joining link is on your ticket once you register."
                    : event.venue && event.city
                      ? event.city
                      : event.category || ""}
                </p>
              </div>
            </div>
          </div>

          {!suspended ? <EventRegisterCard event={event} /> : null}

          <section className="space-y-2 border-t border-line pt-5">
            <h2 className="text-[13px] font-bold text-ink-2">About</h2>
            {/* Markdown, so a description pasted from a brief keeps its
                headings, bold lead-ins and bullets instead of arriving as one
                grey wall. The parser emits no HTML, so nothing pasted here can
                inject markup. */}
            {event.about ? (
              <MarkdownView text={event.about} className="text-[14.5px] leading-relaxed text-ink-2" />
            ) : (
              <p className="text-[14.5px] leading-relaxed text-ink-3">
                {canManage ? "Add a description from Manage so people know what to expect." : "No description yet."}
              </p>
            )}
          </section>

          {gallery.length > 0 ? (
            <section className="space-y-2.5 border-t border-line pt-5">
              <h2 className="text-[13px] font-bold text-ink-2">Photos &amp; videos</h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {gallery.map((g, i) => {
                  const video = galleryItemKind(g) === "video";
                  return (
                    <button
                      key={`${g.url}-${i}`}
                      type="button"
                      onClick={() => openGallery(i)}
                      className="relative aspect-[4/3] overflow-hidden rounded-[14px] bg-card-2"
                    >
                      {video && g.thumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={g.thumb} alt={g.label || ""} className="size-full object-cover" />
                      ) : video ? (
                        <video src={g.url} className="size-full object-cover" muted playsInline preload="metadata" />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={g.url} alt={g.label || ""} className="size-full object-cover" />
                      )}
                      {video ? (
                        <span className="pointer-events-none absolute inset-0 grid place-items-center bg-black/25">
                          <span className="grid size-10 place-items-center rounded-full bg-white/95 text-ink shadow-soft">
                            <Play className="size-4" />
                          </span>
                        </span>
                      ) : null}
                      {g.label ? (
                        <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/60 to-transparent px-2 py-1.5 text-left text-[10px] font-semibold text-white">
                          {g.label}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          <OrgBlock title="Sponsors" rows={event.sponsors || []} />
          <OrgBlock title="Partners" rows={event.partners || []} />
        </div>
      </div>

      <ShareSheet open={share} onClose={() => setShare(false)} title={event.title} seed={canonicalPath || event.slug || event.id} />
    </div>
  );
}

/* Only drawn when a host has added some — an empty "Sponsors" heading is a
   question the reader did not ask. */
function OrgBlock({ title, rows }: { title: string; rows: EventOrgPartner[] }) {
  if (rows.length === 0) return null;
  return (
    <section className="space-y-2.5 border-t border-line pt-5">
      <h2 className="text-[13px] font-bold text-ink-2">{title}</h2>
      <div className="flex flex-wrap gap-2">
        {rows.map((s, i) => (
          <a
            key={`${s.name}-${i}`}
            href={s.website || undefined}
            target={s.website ? "_blank" : undefined}
            rel="noreferrer"
            className={cn(
              "flex min-w-0 items-center gap-2 rounded-full border border-line bg-card py-1 pr-3 pl-1",
              s.website && "hover:border-events/40",
            )}
          >
            {s.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={s.logoUrl} alt="" className="size-7 shrink-0 rounded-full object-cover" />
            ) : (
              <Avatar name={s.name} size={28} />
            )}
            <span className="min-w-0">
              <span className="block truncate text-[12.5px] font-bold text-ink">{s.name}</span>
              {s.tier ? <span className="block truncate text-[10.5px] text-ink-3">{s.tier}</span> : null}
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}
