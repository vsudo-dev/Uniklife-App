"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { LucideIcon } from "@/components/ui/icons";
import {
  ArrowLeft,
  BadgeCheck,
  Bookmark,
  Building2,
  CalendarDays,
  CalendarPlus,
  Clock,
  Globe,
  IndianRupee,
  Loader2,
  MapPin,
  MessageSquare,
  PenLine,
  Share2,
  ShieldAlert,
  Ticket,
  Trash2,
  Users,
} from "@/components/ui/icons";
import { checkPermission } from "@/lib/platform-rbac";
import { Avatar } from "@/components/ui/avatar";
import { Verified } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { RegisterButton } from "@/components/actions/buttons";
import { EventTicketPanel } from "./event-ticket-panel";
import { ShareSheet } from "@/components/feed/share-sheet";
import { EditEventModal } from "@/components/events/edit-event-modal";
import { EventAttendeesPanel } from "@/components/events/event-attendees-panel";
import { EventCountdown } from "@/components/events/event-countdown";
import type { EventItem, EventOrgPartner } from "@/lib/mock";
import {
  eventDateParts,
  formatEventWhen,
  setEventAdminStatus,
} from "@/lib/events";
import { confirmDialog } from "@/lib/confirm";
import {
  applyEventUpdate,
  deleteEvent,
  openViewer,
  startChatWith,
  toast,
  toggleEntityBookmark,
  useStore,
  type MediaItem,
} from "@/lib/store";
import { cn } from "@/lib/utils";

/**
 * Event detail — real cloud fields only.
 * Clean product layout: hero · facts · actions · tabs (overview / people / gallery / organizer).
 */
export function EventDetail({
  event: eventProp,
  canonicalPath,
}: {
  event: EventItem;
  canonicalPath?: string;
}) {
  const router = useRouter();
  const event = useStore((s) => s.events.find((e) => e.id === eventProp.id) ?? eventProp);
  const registered = useStore((s) => !!s.registered[event.id]);
  const authUser = useStore((s) => s.authUser);
  const bookKey = `event:${event.id}`;
  const bookmarked = useStore((s) => !!s.bookmarks[bookKey]);

  const [share, setShare] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [modBusy, setModBusy] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const online = event.mode === "Online";
  const isHost = !!(authUser?.id && event.hostId && authUser.id === event.hostId);
  const canDelete = isHost || isAdmin;
  const canEdit = isHost || isAdmin;
  const canSeeAttendees = isHost || isAdmin;
  const gallery = event.gallery || [];
  const suspended = event.adminStatus === "suspended" || event.adminStatus === "rejected";
  const place = online ? "Online event" : event.venue || event.city || "Venue TBA";
  const free = !event.price || /^free$/i.test(event.price);
  const dateParts = eventDateParts(event);
  const whenLabel = formatEventWhen(event);

  useEffect(() => {
    let active = true;
    void checkPermission("events.write", authUser?.id).then((ok) => {
      if (active) setIsAdmin(ok);
    });
    return () => {
      active = false;
    };
  }, [authUser?.id]);

  async function onDeleteEvent() {
    const ok = await confirmDialog({
      title: isAdmin && !isHost ? "Admin: delete this event?" : "Delete your event?",
      description: "This removes the event from the public list. Registrations will no longer apply.",
      detail: event.title,
      confirmLabel: "Delete event",
      tone: "danger",
    });
    if (!ok) return;
    setDeleting(true);
    const success = await deleteEvent(event.id);
    setDeleting(false);
    if (success) router.push("/events");
  }

  async function onModerate(status: "active" | "suspended" | "rejected") {
    const labels = {
      active: "Mark verified / active?",
      suspended: "Suspend this event?",
      rejected: "Reject as fraudulent?",
    };
    const ok = await confirmDialog({
      title: labels[status],
      description:
        status === "active"
          ? "Event is visible to everyone as a trusted listing."
          : "Hidden from most visitors. Host can still see it.",
      detail: event.title,
      confirmLabel: status === "active" ? "Verify" : status === "suspended" ? "Suspend" : "Reject",
      tone: status === "active" ? "primary" : "danger",
    });
    if (!ok) return;
    setModBusy(true);
    const res = await setEventAdminStatus(event.id, status);
    setModBusy(false);
    if (res.error || !res.event) {
      toast(res.error || "Moderation failed", "danger");
      return;
    }
    applyEventUpdate(res.event);
    toast(`Event ${status}`, status === "active" ? "success" : "danger");
  }

  function contactOrganizer() {
    startChatWith(event.host);
    router.push("/messages");
  }

  function addToCalendar() {
    if (!event.startsAt) {
      toast("No start time set for this event yet", "info");
      return;
    }
    const start = new Date(event.startsAt);
    if (Number.isNaN(start.getTime())) {
      toast("Invalid event date", "danger");
      return;
    }
    const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
    const fmt = (d: Date) =>
      d
        .toISOString()
        .replace(/[-:]/g, "")
        .replace(/\.\d{3}/, "");
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "BEGIN:VEVENT",
      `DTSTART:${fmt(start)}`,
      `DTEND:${fmt(end)}`,
      `SUMMARY:${event.title.replace(/\n/g, " ")}`,
      `DESCRIPTION:${(event.about || "").replace(/\n/g, " ").slice(0, 400)}`,
      `LOCATION:${(place || "").replace(/\n/g, " ")}`,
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
    toast("Calendar file downloaded", "success");
  }

  const facts: { icon: LucideIcon; label: string; value: string }[] = [
    {
      icon: CalendarDays,
      label: "When",
      value: whenLabel,
    },
    {
      icon: online ? Globe : MapPin,
      label: online ? "Format" : "Where",
      value: place,
    },
    {
      icon: Users,
      label: "Going",
      value: `${event.attendees || "0"}${event.capacity ? ` / ${event.capacity}` : ""}`,
    },
    {
      icon: IndianRupee,
      label: "Price",
      value: free ? "Free" : event.price || "Free",
    },
  ];

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 text-left sm:space-y-5">
      {/* Back */}
      <button
        type="button"
        onClick={() => router.push("/events")}
        className="inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-[12px] font-bold text-ink-2 transition hover:bg-card-2 hover:text-ink"
      >
        <ArrowLeft className="size-3.5" />
        Events
      </button>

      {suspended && (
        <div className="flex items-start gap-2.5 rounded-[14px] border border-danger/25 bg-danger/5 px-3.5 py-3">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-danger" />
          <div className="min-w-0 text-left">
            <p className="text-[13px] font-bold text-danger">
              {event.adminStatus === "rejected" ? "Rejected by platform" : "Suspended by platform"}
            </p>
            <p className="mt-0.5 text-[12px] leading-relaxed text-ink-3">
              {event.adminNote || "This event is hidden from public discovery while under review."}
            </p>
          </div>
        </div>
      )}

      {/* Hero card */}
      <article className="overflow-hidden rounded-[18px] border border-line bg-card shadow-soft">
        <div className="relative h-36 overflow-hidden sm:h-44">
          {event.coverUrl ? (
            <div
              className="absolute inset-0 bg-cover bg-center"
              style={{ backgroundImage: `url(${event.coverUrl})` }}
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-events/20 via-events/8 to-card-2" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-card via-card/50 to-transparent" />
          <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
            {event.category ? (
              <span className="rounded-full bg-card px-2.5 py-1 text-[10px] font-bold text-events shadow-soft ring-1 ring-line">
                {event.category}
              </span>
            ) : null}
            <span className="rounded-full bg-card px-2.5 py-1 text-[10px] font-semibold text-ink-2 shadow-soft ring-1 ring-line">
              {online ? "Online" : "In person"}
            </span>
            {registered ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-success px-2.5 py-1 text-[10px] font-bold text-white shadow-soft">
                <BadgeCheck className="size-3" />
                Going
              </span>
            ) : null}
          </div>
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          {/* Title row — relative+z so the -mt-10 date badge paints ABOVE the
             cover's opaque `from-card` gradient (the cover div is positioned,
             so without this it would cover the pulled-up badge's top). */}
          <div className="relative z-10 flex min-w-0 items-start gap-3">
            {event.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={event.logoUrl}
                alt=""
                className="-mt-10 size-14 shrink-0 rounded-[14px] object-cover shadow-soft ring-2 ring-card sm:size-16"
              />
            ) : (
              <span className="-mt-10 flex size-14 shrink-0 flex-col items-center justify-center rounded-[14px] bg-[color-mix(in_srgb,var(--color-events)_12%,var(--color-card))] text-events shadow-soft ring-2 ring-card sm:size-16">
                <span className="text-lg font-extrabold tabular-nums leading-none">
                  {dateParts.day}
                </span>
                <span className="mt-0.5 text-[10px] font-bold tracking-wide uppercase">
                  {dateParts.month}
                </span>
              </span>
            )}
            <div className="min-w-0 flex-1 pt-0.5">
              <h1 className="text-[1.25rem] font-extrabold leading-snug tracking-tight text-ink sm:text-[1.4rem]">
                {event.title}
              </h1>
              <p className="mt-1.5 flex min-w-0 items-center gap-1.5 text-[13px] text-ink-2">
                <Avatar name={event.host} size={22} />
                <span className="min-w-0 truncate">
                  by <span className="font-semibold text-ink">{event.host}</span>
                  {isHost ? " (you)" : ""}
                </span>
                {event.hostId ? <Verified className="size-3.5 shrink-0" /> : null}
              </p>
              <p className="mt-1.5 flex min-w-0 items-start gap-1.5 text-[12px] font-semibold leading-snug text-ink-2">
                <CalendarDays className="mt-0.5 size-3.5 shrink-0 text-events" />
                <span className="min-w-0">{whenLabel}</span>
              </p>
            </div>
          </div>

          {/* Live countdown */}
          <EventCountdown startsAt={event.startsAt} />

          {/* Fact grid */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {facts.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.label}
                  className="min-w-0 rounded-[12px] border border-line bg-card-2/50 px-2.5 py-2.5 text-left"
                >
                  <p className="flex items-center gap-1 text-[10px] font-medium text-ink-3">
                    <Icon className="size-3 shrink-0 text-events" strokeWidth={2} />
                    {f.label}
                  </p>
                  <p
                    className={cn(
                      "mt-1 text-[12.5px] font-semibold leading-snug text-ink",
                      f.label === "When" ? "line-clamp-3" : "line-clamp-2",
                    )}
                  >
                    {f.value}
                  </p>
                </div>
              );
            })}
          </div>

          {!suspended && (
            <div className="border-t border-line pt-4">
              <EventTicketPanel eventId={event.id} />
            </div>
          )}

          {/* Primary actions — stack cleanly on mobile, row on desktop */}
          {!suspended && (
            <div className="space-y-2.5 border-t border-line pt-4">
              <div className="min-w-0">
                <RegisterButton id={event.id} full />
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center">
                <button type="button" onClick={addToCalendar} className={btn("soft", "sm", "min-h-9 justify-center")}>
                  <CalendarPlus className="size-3.5" />
                  Calendar
                </button>
                <button type="button" onClick={contactOrganizer} className={btn("soft", "sm", "min-h-9 justify-center")}>
                  <MessageSquare className="size-3.5" />
                  Contact
                </button>
                <button type="button" onClick={() => setShare(true)} className={btn("soft", "sm", "min-h-9 justify-center")}>
                  <Share2 className="size-3.5" />
                  Share
                </button>
                <button
                  type="button"
                  onClick={() => toggleEntityBookmark(bookKey)}
                  aria-label={bookmarked ? "Saved" : "Save"}
                  className={btn(bookmarked ? "events" : "soft", "sm", "min-h-9 justify-center")}
                >
                  <Bookmark className={cn("size-3.5", bookmarked && "fill-current")} />
                  <span className="sm:hidden">{bookmarked ? "Saved" : "Save"}</span>
                </button>
              </div>
            </div>
          )}

          {/* Host / admin tools */}
          {(canEdit || canDelete || isAdmin) && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
              {canEdit && (
                <button type="button" onClick={() => setEditOpen(true)} className={btn("primary", "sm")}>
                  <PenLine className="size-3.5" />
                  Edit event
                </button>
              )}
              {isAdmin && event.adminStatus !== "active" && (
                <button
                  type="button"
                  disabled={modBusy}
                  onClick={() => void onModerate("active")}
                  className={btn("soft", "sm")}
                >
                  <BadgeCheck className="size-3.5 text-success" />
                  Verify
                </button>
              )}
              {isAdmin && event.adminStatus !== "suspended" && (
                <button
                  type="button"
                  disabled={modBusy}
                  onClick={() => void onModerate("suspended")}
                  className={btn("soft", "sm")}
                >
                  <ShieldAlert className="size-3.5 text-warning" />
                  Suspend
                </button>
              )}
              {canDelete && (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void onDeleteEvent()}
                  className={btn("soft", "sm", "text-danger")}
                >
                  {deleting ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="size-3.5" />
                  )}
                  {isAdmin && !isHost ? "Admin delete" : "Delete"}
                </button>
              )}
            </div>
          )}
        </div>
      </article>

      {/* Tabs — only real surfaces */}
      <Tabs
        urlKey="tab"
        items={[
          {
            id: "overview",
            label: "Overview",
            content: (
              <Overview
                event={event}
                isHost={isHost}
                gallery={gallery}
                onEdit={canEdit ? () => setEditOpen(true) : undefined}
              />
            ),
          },
          ...(canSeeAttendees
            ? [
                {
                  id: "attendees",
                  label: "People",
                  badge: event.attendeeCount || undefined,
                  content: (
                    <EventAttendeesPanel eventId={event.id} canManage={canSeeAttendees} />
                  ),
                },
              ]
            : []),
          ...(gallery.length
            ? [
                {
                  id: "gallery",
                  label: "Gallery",
                  badge: gallery.length,
                  content: <EventGallery gallery={gallery} title={event.title} />,
                },
              ]
            : []),
          {
            id: "organizer",
            label: "Organizer",
            content: <Organizer event={event} isHost={isHost} onContact={contactOrganizer} />,
          },
        ]}
      />

      <ShareSheet
        open={share}
        onClose={() => setShare(false)}
        title={event.title}
        seed={canonicalPath || event.slug || event.id}
      />
      <EditEventModal open={editOpen} onClose={() => setEditOpen(false)} event={event} />
    </div>
  );
}

/* -------------------------------- Overview -------------------------------- */

function Overview({
  event,
  isHost,
  gallery,
  onEdit,
}: {
  event: EventItem;
  isHost?: boolean;
  gallery: { url: string; label?: string }[];
  onEdit?: () => void;
}) {
  const online = event.mode === "Online";
  const sponsors = event.sponsors || [];
  const partners = event.partners || [];

  const details: { icon: LucideIcon; k: string; v: string }[] = [
    {
      icon: CalendarDays,
      k: "Date & time",
      v: formatEventWhen(event),
    },
    {
      icon: online ? Globe : MapPin,
      k: online ? "Online" : "Venue",
      v: online ? "Link shared after registration" : event.venue || event.city || "TBA",
    },
    {
      icon: Users,
      k: "Attendance",
      v: `${event.attendees} going${event.seatsLeft ? ` · ${event.seatsLeft} seats left` : ""}${event.capacity ? ` · cap ${event.capacity}` : ""}`,
    },
    {
      icon: Ticket,
      k: "Ticket",
      v: `${event.price || "Free"}${event.category ? ` · ${event.category}` : ""}`,
    },
    {
      icon: Building2,
      k: "Organizer",
      v: isHost ? `${event.host} (you)` : event.host,
    },
    {
      icon: Clock,
      k: "Status",
      v:
        event.adminStatus && event.adminStatus !== "active"
          ? event.adminStatus
          : "Open for registration",
    },
  ];

  return (
    <div className="space-y-3 text-left">
      <section className="rounded-[16px] border border-line bg-card p-4 shadow-soft">
        <h2 className="text-[13px] font-bold tracking-tight text-ink">About this event</h2>
        <p className="mt-2 text-[13px] leading-relaxed whitespace-pre-wrap text-ink-2">
          {event.about ||
            (isHost
              ? "Add a description via Edit event so attendees know what to expect."
              : "No description yet.")}
        </p>
      </section>

      {gallery.length > 0 && (
        <section className="rounded-[16px] border border-line bg-card p-4 shadow-soft">
          <h2 className="text-[13px] font-bold tracking-tight text-ink">Photos</h2>
          <p className="mt-0.5 text-[12px] text-ink-3">From the host</p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {gallery.slice(0, 6).map((g, i) => (
              <button
                key={`${g.url}-${i}`}
                type="button"
                onClick={() => {
                  const items: MediaItem[] = gallery.map((x, j) => ({
                    id: `ev-g-${j}`,
                    kind: "image" as const,
                    url: x.url,
                    label: x.label || `Photo ${j + 1}`,
                    grad: "from-events/20 to-brand/15",
                  }));
                  openViewer(items, i);
                }}
                className="relative aspect-[4/3] overflow-hidden rounded-[12px] bg-card-2"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={g.url} alt={g.label || ""} className="size-full object-cover" />
                {g.label ? (
                  <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/60 to-transparent px-2 py-1.5 text-left text-[10px] font-semibold text-white">
                    {g.label}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="rounded-[16px] border border-line bg-card p-4 shadow-soft">
        <h2 className="text-[13px] font-bold tracking-tight text-ink">Details</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {details.map((d) => {
            const Icon = d.icon;
            return (
              <div key={d.k} className="flex min-w-0 items-start gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-events/10 text-events">
                  <Icon className="size-4" strokeWidth={2} />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-ink-3">{d.k}</p>
                  <p className="mt-0.5 text-[13px] font-semibold leading-snug text-ink">{d.v}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <OrgBlock
        title="Sponsors"
        emptyHint={
          isHost ? "Add sponsors in Edit event." : "No sponsors listed yet."
        }
        rows={sponsors}
        onEdit={onEdit}
      />
      <OrgBlock
        title="Partners"
        emptyHint={
          isHost ? "Add partners in Edit event." : "No partners listed yet."
        }
        rows={partners}
        onEdit={onEdit}
      />
    </div>
  );
}

function OrgBlock({
  title,
  emptyHint,
  rows,
  onEdit,
}: {
  title: string;
  emptyHint: string;
  rows: EventOrgPartner[];
  onEdit?: () => void;
}) {
  return (
    <section className="rounded-[16px] border border-line bg-card p-4 shadow-soft">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[13px] font-bold tracking-tight text-ink">{title}</h2>
        {onEdit ? (
          <button type="button" onClick={onEdit} className={btn("soft", "sm")}>
            <PenLine className="size-3.5" />
            Manage
          </button>
        ) : null}
      </div>
      {rows.length === 0 ? (
        <p className="mt-3 text-[13px] text-ink-3">{emptyHint}</p>
      ) : (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {rows.map((s, i) => (
            <div
              key={`${s.name}-${i}`}
              className="flex min-w-0 items-center gap-2.5 rounded-[12px] border border-line bg-card-2/40 p-2.5"
            >
              {s.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.logoUrl} alt="" className="size-9 shrink-0 rounded-[10px] object-cover" />
              ) : (
                <Avatar name={s.name} size={36} shape="squircle" />
              )}
              <div className="min-w-0">
                <p className="truncate text-[13px] font-bold text-ink">{s.name}</p>
                <p className="truncate text-[11px] text-ink-3">
                  {s.tier || s.blurb || title.slice(0, -1)}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function EventGallery({
  gallery,
  title,
}: {
  gallery: { url: string; label?: string }[];
  title: string;
}) {
  const items: MediaItem[] = gallery.map((g, i) => ({
    id: `ev-gal-${i}`,
    kind: "image" as const,
    url: g.url,
    label: g.label || `${title} · ${i + 1}`,
    grad: "from-events/20 to-brand/15",
  }));
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
      {gallery.map((g, i) => (
        <button
          key={`${g.url}-${i}`}
          type="button"
          onClick={() => openViewer(items, i)}
          className="relative aspect-[4/3] overflow-hidden rounded-[12px] bg-card-2 transition hover:opacity-95"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={g.url} alt={g.label || ""} className="size-full object-cover" />
          {g.label ? (
            <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/55 to-transparent p-2 text-left text-[11px] font-semibold text-white">
              {g.label}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

function Organizer({
  event,
  isHost,
  onContact,
}: {
  event: EventItem;
  isHost?: boolean;
  onContact: () => void;
}) {
  const cards = [
    { label: "Registrations", value: event.attendees },
    { label: "Price", value: event.price || "Free" },
    { label: "Capacity", value: event.capacity || "—" },
    { label: "Format", value: event.mode },
    { label: "City", value: event.city || (event.mode === "Online" ? "Online" : "—") },
    { label: "Category", value: event.category || "Event" },
  ];
  return (
    <div className="space-y-3 text-left">
      <section className="rounded-[16px] border border-line bg-card p-4 shadow-soft">
        <div className="flex flex-wrap items-center gap-3">
          <Avatar name={event.host} size={52} />
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-bold tracking-tight text-ink">
              {event.host}
              {isHost ? " (you)" : ""}
            </p>
            <p className="mt-0.5 text-[12px] text-ink-3">Event organizer · Uniklife</p>
          </div>
          {!isHost && (
            <button type="button" onClick={onContact} className={btn("events", "sm")}>
              <MessageSquare className="size-3.5" />
              Message
            </button>
          )}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {cards.map((c) => (
          <div
            key={c.label}
            className="min-w-0 rounded-[12px] border border-line bg-card px-3 py-2.5 text-left shadow-soft"
          >
            <p className="text-[10px] font-medium text-ink-3">{c.label}</p>
            <p className="mt-1 truncate text-[13px] font-bold text-ink">{c.value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
