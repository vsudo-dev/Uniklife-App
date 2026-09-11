/* Events data layer — same cloud tables as web (events, event_registrations). */

import { currentUserId } from "@/lib/auth-cache";
import { supabase } from "@/lib/supabase";

export type EventMode = "Online" | "In-person";
export type EventRsvpStatus = "interested" | "going";

export type EventOrgPartner = {
  name: string;
  tier?: string;
  blurb?: string;
  logoUrl?: string;
  website?: string;
};

export type EventGalleryKind = "image" | "video";

export type EventGalleryItem = {
  url: string;
  label?: string;
  kind?: EventGalleryKind;
  thumb?: string;
};

export type UbEvent = {
  id: string;
  slug: string;
  title: string;
  host: string;
  hostId?: string;
  mode: EventMode;
  city?: string;
  attendees: string;
  attendeeCount: number;
  day: string;
  month: string;
  time?: string;
  timezone: string;
  venue?: string;
  price: string;
  capacity?: string;
  seatsLeft?: string;
  category?: string;
  about?: string;
  startsAt?: string;
  coverUrl?: string;
  logoUrl?: string;
  gallery: EventGalleryItem[];
  sponsors: EventOrgPartner[];
  partners: EventOrgPartner[];
  adminStatus: "active" | "pending" | "suspended" | "rejected";
  adminNote?: string;
  /** Set when the event is scoped to a community (community-hosted). */
  communityId?: string;
};

/**
 * Events' accent — identical to Learning's, and to everything else.
 *
 * The old comment promised "cyan — distinct from Learning teal", and that
 * distinction is exactly what was removed: sections are no longer colour-coded.
 * Same three theme colours as LEARN, deliberately.
 */
export const EVENTS = {
  solid: "#14406E",
  soft: "#E7EDF6",
  mid: "#14406E",
  text: "#14406E",
  border: "#DDE3EC",
};

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

type Row = Record<string, unknown>;

function inferGalleryKind(url: string): EventGalleryKind {
  if (/\.(mp4|webm|mov|m4v|3gp)(\?|#|$)/i.test(url) || /(youtube\.com|youtu\.be|vimeo\.com)\//i.test(url)) {
    return "video";
  }
  return "image";
}

export function galleryItemKind(item: EventGalleryItem): EventGalleryKind {
  if (item.kind === "video" || item.kind === "image") return item.kind;
  return inferGalleryKind(item.url);
}

function parseGallery(raw: unknown): EventGalleryItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === "string" && item.trim()) {
        const url = item.trim();
        return { url, kind: inferGalleryKind(url) };
      }
      if (item && typeof item === "object") {
        const o = item as Record<string, unknown>;
        const url = s(o.url);
        if (!url) return null;
        const kindRaw = s(o.kind).toLowerCase();
        const kind: EventGalleryKind =
          kindRaw === "video" || kindRaw === "image" ? kindRaw : inferGalleryKind(url);
        return {
          url,
          label: s(o.label) || undefined,
          kind,
          thumb: s(o.thumb) || undefined,
        };
      }
      return null;
    })
    .filter(Boolean) as EventGalleryItem[];
}

function parseOrgPartners(raw: unknown): EventOrgPartner[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const o = item as Record<string, unknown>;
      const name = s(o.name).trim();
      if (!name) return null;
      return {
        name,
        tier: s(o.tier) || undefined,
        blurb: s(o.blurb) || undefined,
        logoUrl: s(o.logo_url) || s(o.logoUrl) || undefined,
        website: s(o.website) || undefined,
      };
    })
    .filter(Boolean) as EventOrgPartner[];
}

export function normalizeEventMode(raw: unknown): EventMode {
  const v = s(raw).trim().toLowerCase();
  if (!v) return "In-person";
  if (v === "online" || v === "virtual" || v === "webinar" || v.includes("online")) {
    return "Online";
  }
  return "In-person";
}

export function mapEventRow(r: Row): UbEvent {
  const startsRaw = r.starts_at ? s(r.starts_at) : "";
  const at = startsRaw ? new Date(startsRaw) : null;
  const valid = at && !Number.isNaN(at.getTime()) ? at : null;
  const slug = s(r.slug) || s(r.id);
  const eventTime = s(r.event_time).trim();
  const status = s(r.admin_status, "active");
  return {
    id: s(r.id),
    slug,
    day: valid ? String(valid.getDate()).padStart(2, "0") : "—",
    month: valid ? valid.toLocaleString("en-US", { month: "short" }) : "",
    title: s(r.title) || "Untitled event",
    host: s(r.host_name, "Host") || "Host",
    hostId: s(r.host_id) || undefined,
    mode: normalizeEventMode(r.mode),
    city: s(r.city) || undefined,
    attendees: n(r.attendee_count).toLocaleString("en-IN"),
    attendeeCount: n(r.attendee_count),
    time:
      eventTime ||
      (valid
        ? valid.toLocaleTimeString("en-IN", {
            hour: "numeric",
            minute: "2-digit",
            hour12: true,
          })
        : undefined),
    timezone: s(r.timezone) || "IST",
    venue: s(r.venue) || undefined,
    price: s(r.price) || "Free",
    capacity: s(r.capacity) || undefined,
    seatsLeft: s(r.seats_left) || undefined,
    category: s(r.category) || undefined,
    about: s(r.description) || undefined,
    startsAt: startsRaw || undefined,
    coverUrl: s(r.cover_url) || undefined,
    logoUrl: s(r.logo_url) || undefined,
    gallery: parseGallery(r.gallery),
    sponsors: parseOrgPartners(r.sponsors),
    partners: parseOrgPartners(r.partners),
    adminStatus:
      status === "pending" || status === "suspended" || status === "rejected"
        ? status
        : "active",
    adminNote: s(r.admin_note) || undefined,
    communityId: s(r.community_id) || undefined,
  };
}

export function eventPath(event: Pick<UbEvent, "id" | "slug" | "title">): string {
  const slug = (event.slug || event.id || "").trim();
  return `/event/${encodeURIComponent(slug)}`;
}

export function parseEventStart(event: Pick<UbEvent, "startsAt">): Date | null {
  if (!event.startsAt) return null;
  const d = new Date(event.startsAt);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function eventDateParts(event: Pick<UbEvent, "startsAt" | "day" | "month">): {
  day: string;
  month: string;
  year: string;
} {
  const d = parseEventStart(event);
  if (d) {
    return {
      day: String(d.getDate()).padStart(2, "0"),
      month: d.toLocaleString("en-US", { month: "short" }),
      year: String(d.getFullYear()),
    };
  }
  return {
    day: event.day && event.day !== "—" ? event.day.padStart(2, "0") : "—",
    month: event.month || "—",
    year: "",
  };
}

export function formatEventWhen(event: UbEvent): string {
  const d = parseEventStart(event);
  const tz = (event.timezone || "IST").trim();
  if (d) {
    const date = d.toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    const time =
      (event.time || "").trim() ||
      d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
    return [date, time, tz].filter(Boolean).join(" · ");
  }
  const parts = eventDateParts(event);
  const dateLabel =
    parts.day !== "—" && parts.month !== "—"
      ? `${parts.day} ${parts.month}${parts.year ? ` ${parts.year}` : ""}`
      : "";
  return [dateLabel, event.time, dateLabel || event.time ? tz : ""].filter(Boolean).join(" · ") || "Date TBA";
}

export function formatEventWhenShort(event: UbEvent): string {
  const d = parseEventStart(event);
  if (d) {
    const date = d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
    const time =
      (event.time || "").trim() ||
      d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
    return [date, time].filter(Boolean).join(" · ");
  }
  const parts = eventDateParts(event);
  if (parts.day === "—" && parts.month === "—") return (event.time || "").trim() || "Date TBA";
  return [`${parts.day} ${parts.month}`, event.time].filter(Boolean).join(" · ");
}

export type CountdownStatus = "upcoming" | "live" | "ended" | "tba";

export type EventCountdownState = {
  status: CountdownStatus;
  totalMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  /** Short chip label e.g. "3d 4h" or "Live". */
  label: string;
  /** Longer sentence for the detail header. */
  headline: string;
};

const LIVE_WINDOW_MS = 3 * 60 * 60 * 1000; // live for 3h after start
const MS_DAY = 86_400_000;
const MS_HOUR = 3_600_000;
const MS_MIN = 60_000;

/**
 * Absolute remaining time until `startsAt`, broken into full 24h/60m/60s
 * blocks — mirrors the web countdown so mobile can render the same
 * Days · Hours · Mins · Secs grid.
 */
export function getEventCountdown(
  startsAt: string | null | undefined,
  nowMs = Date.now(),
): EventCountdownState {
  const empty = (
    status: CountdownStatus,
    label: string,
    headline: string,
  ): EventCountdownState => ({
    status,
    totalMs: 0,
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
    label,
    headline,
  });

  if (!startsAt) return empty("tba", "TBA", "Date to be announced");
  const start = new Date(startsAt).getTime();
  if (Number.isNaN(start)) return empty("tba", "TBA", "Date to be announced");

  const diff = start - nowMs;
  if (diff <= 0 && diff > -LIVE_WINDOW_MS) {
    return empty("live", "Live", "Happening now");
  }
  if (diff <= -LIVE_WINDOW_MS) {
    return empty("ended", "Ended", "This event has ended");
  }

  const totalMs = diff;
  const days = Math.floor(totalMs / MS_DAY);
  const hours = Math.floor((totalMs % MS_DAY) / MS_HOUR);
  const minutes = Math.floor((totalMs % MS_HOUR) / MS_MIN);
  const seconds = Math.floor((totalMs % MS_MIN) / 1000);

  const label =
    days > 0
      ? `${days}d ${hours}h`
      : hours > 0
        ? `${hours}h ${minutes}m`
        : minutes > 0
          ? `${minutes}m ${seconds}s`
          : `${seconds}s`;
  const headline =
    days > 0
      ? `${days} day${days === 1 ? "" : "s"} ${hours}h ${minutes}m left`
      : hours > 0
        ? `${hours}h ${minutes}m ${seconds}s left`
        : `${minutes}m ${seconds}s left`;

  return { status: "upcoming", totalMs, days, hours, minutes, seconds, label, headline };
}

export async function fetchEvents(limit = 60): Promise<UbEvent[]> {
  if (!supabase) return [];

  // Prefer active + not rejected
  const withStatus = await supabase
    .from("events")
    .select("*")
    // A deleted event stays readable by its own host — see the note at the top
    // of this change — so the list has to exclude it explicitly.
    .is("deleted_at", null)
    .neq("admin_status", "rejected")
    .order("starts_at", { ascending: true })
    .limit(limit);

  if (!withStatus.error && withStatus.data) {
    return (withStatus.data as Row[])
      .map(mapEventRow)
      .filter((e) => e.adminStatus !== "suspended");
  }

  const { data, error } = await supabase
    .from("events")
    .select("*")
    .is("deleted_at", null)
    .order("starts_at", { ascending: true })
    .limit(limit);
  if (error || !data) {
    const plain = await supabase.from("events")
      .select("*")
      .is("deleted_at", null).limit(limit);
    return (plain.data ?? []).map((r) => mapEventRow(r as Row));
  }
  return (data as Row[]).map(mapEventRow);
}

export async function fetchEventByKey(key: string): Promise<{ event: UbEvent | null; error?: string }> {
  if (!supabase || !key?.trim()) return { event: null, error: "Missing event" };
  const safe = decodeURIComponent(key).trim();

  if (/^[0-9a-f-]{36}$/i.test(safe)) {
    const byId = await supabase
      .from("events")
      .select("*")
      .eq("id", safe)
      .is("deleted_at", null)
      .maybeSingle();
    if (!byId.error && byId.data) return { event: mapEventRow(byId.data as Row) };
  }

  const bySlug = await supabase
    .from("events")
    .select("*")
    .eq("slug", safe)
    .is("deleted_at", null)
    .maybeSingle();
  if (!bySlug.error && bySlug.data) return { event: mapEventRow(bySlug.data as Row) };

  const { data: rows } = await supabase
    .from("events")
    .select("*")
    .is("deleted_at", null)
    .ilike("title", `%${safe.replace(/-/g, " ")}%`)
    .limit(8);
  const match = (rows ?? []).find((r) => {
    const t = s((r as Row).title)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    return t === safe || s((r as Row).slug) === safe;
  });
  if (match) return { event: mapEventRow(match as Row) };
  return { event: null, error: "Event not found" };
}

/** Map of eventId → rsvp status for the signed-in user. */
export async function fetchMyEventRsvps(
  userId: string,
): Promise<Record<string, EventRsvpStatus>> {
  if (!supabase || !userId) return {};
  const { data } = await supabase
    .from("event_registrations")
    .select("event_id, status")
    .eq("user_id", userId);
  const map: Record<string, EventRsvpStatus> = {};
  for (const row of data ?? []) {
    const r = row as Row;
    const id = s(r.event_id);
    const st = s(r.status, "going");
    if (id) map[id] = st === "interested" ? "interested" : "going";
  }
  return map;
}

export async function setEventRsvp(
  eventId: string,
  status: EventRsvpStatus | null,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Cloud is offline" };
  const uid = await currentUserId();
  if (!uid) return { error: "Sign in required" };
  if (!eventId || !/^[0-9a-f-]{36}$/i.test(eventId)) return { error: "Invalid event" };

  if (status === null) {
    const { error } = await supabase
      .from("event_registrations")
      .delete()
      .eq("event_id", eventId)
      .eq("user_id", uid);
    return error ? { error: error.message } : {};
  }

  const { error } = await supabase.from("event_registrations").upsert(
    { event_id: eventId, user_id: uid, status },
    { onConflict: "event_id,user_id" },
  );
  return error ? { error: error.message } : {};
}

/**
 * Soft-delete an event (host or platform admin). Falls back to a hard delete
 * if the soft-delete column/policy blocks the update. Mirrors the web flow.
 */
export async function deleteEventRemote(
  eventId: string,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Cloud is offline" };
  if (!eventId || !/^[0-9a-f-]{36}$/i.test(eventId)) return { error: "Invalid event" };

  const uid = await currentUserId();
  if (!uid) return { error: "Sign in required" };

  /**
   * Count the affected rows instead of reading one back.
   *
   * This used to end in .select("id").maybeSingle() and treat "no row returned"
   * as failure, falling through to a hard delete. But the row it asks for is the
   * one it just marked deleted, and p_event_read hides deleted rows — so whether
   * the soft delete "worked" depended entirely on a second policy happening to
   * grant SELECT as a side effect. Tightening that policy would have silently
   * turned every soft delete into a permanent one.
   *
   * count is derived from the rows the UPDATE matched, so it does not need read
   * access to the result.
   */
  const { error: softErr, count } = await supabase
    .from("events")
    .update({ deleted_at: new Date().toISOString() }, { count: "exact" })
    .eq("id", eventId)
    .is("deleted_at", null);

  if (!softErr) {
    /**
     * Nothing matched means the event was already deleted — the only other way
     * to match nothing is RLS filtering it out, and the delete control is shown
     * only to people that policy admits. Reporting success is right for the
     * first case and, in the unlikely second, leaves the row for the user to see
     * again. The previous behaviour destroyed it outright, and that is not
     * recoverable.
     */
    return {};
  }

  const { error: hardErr } = await supabase.from("events").delete().eq("id", eventId);
  if (hardErr) {
    return {
      error:
        hardErr.message ||
        softErr?.message ||
        "Only the host or a platform admin can remove this event",
    };
  }
  return {};
}

/** Host updates the event's logo / cover (RLS lets the host write their event). */
export async function updateEventMedia(
  eventId: string,
  patch: { logoUrl?: string; coverUrl?: string },
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Cloud is offline" };
  if (!eventId || !/^[0-9a-f-]{36}$/i.test(eventId)) return { error: "Invalid event" };
  const body: Record<string, unknown> = {};
  if (patch.logoUrl !== undefined) body.logo_url = patch.logoUrl || null;
  if (patch.coverUrl !== undefined) body.cover_url = patch.coverUrl || null;
  if (!Object.keys(body).length) return {};
  const { error } = await supabase.from("events").update(body).eq("id", eventId);
  return error ? { error: error.message } : {};
}

export type EventAttendee = {
  userId: string;
  status: EventRsvpStatus;
  name: string;
  company?: string;
  city?: string;
  avatarUrl?: string;
};

export async function fetchEventAttendees(
  eventId: string,
): Promise<{ attendees: EventAttendee[]; error?: string }> {
  if (!supabase) return { attendees: [], error: "Cloud is offline" };
  if (!eventId || !/^[0-9a-f-]{36}$/i.test(eventId)) {
    return { attendees: [], error: "Invalid event" };
  }

  const { data: regs, error } = await supabase
    .from("event_registrations")
    .select("user_id, status, created_at")
    .eq("event_id", eventId)
    .order("created_at", { ascending: false });

  if (error) return { attendees: [], error: error.message };
  if (!regs?.length) return { attendees: [] };

  const ids = regs.map((r) => s((r as Row).user_id)).filter(Boolean);
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, name, company, city, avatar_url")
    .in("id", ids);

  const byId = new Map((profiles ?? []).map((p) => [s((p as Row).id), p as Row]));

  return {
    attendees: regs.map((r) => {
      const row = r as Row;
      const uid = s(row.user_id);
      const p = byId.get(uid) ?? {};
      const st = s(row.status, "going");
      return {
        userId: uid,
        status: st === "interested" ? "interested" : "going",
        name: s(p.name, "Member"),
        company: s(p.company) || undefined,
        city: s(p.city) || undefined,
        avatarUrl: s(p.avatar_url) || undefined,
      };
    }),
  };
}

export type EventGoingPreview = {
  userId: string;
  name: string;
  avatarUrl?: string;
};

export async function fetchEventGoingPreview(
  eventId: string,
  limit = 12,
): Promise<EventGoingPreview[]> {
  if (!supabase || !eventId || !/^[0-9a-f-]{36}$/i.test(eventId)) return [];
  const { data, error } = await supabase.rpc("p_event_going_preview", {
    p_event_id: eventId,
    p_limit: Math.max(1, Math.min(limit, 24)),
  });
  if (error || !Array.isArray(data)) return [];
  return data
    .map((row) => {
      const r = row as Row;
      const userId = s(r.user_id);
      if (!userId) return null;
      return {
        userId,
        name: s(r.name, "Member"),
        avatarUrl: s(r.avatar_url) || undefined,
      };
    })
    .filter(Boolean) as EventGoingPreview[];
}

/**
 * Remove one person's registration — the host striking someone off their event.
 *
 * Distinct from setEventRsvp(id, null), which can only ever remove the CALLER.
 * This targets another user, so it depends on the host clause added to
 * p_evreg_delete in migration 0092.
 *
 * The row count is checked rather than just the error. A DELETE that RLS filters
 * down to nothing is not an error — PostgREST returns success with zero rows — so
 * without this a host without permission would see a cheerful confirmation and no
 * change at all.
 */
export async function removeEventAttendee(
  eventId: string,
  userId: string,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Cloud is offline" };
  if (!eventId || !/^[0-9a-f-]{36}$/i.test(eventId)) {
    return { error: "Invalid event" };
  }
  if (!userId || !/^[0-9a-f-]{36}$/i.test(userId)) {
    return { error: "Invalid member" };
  }
  const { data, error } = await supabase
    .from("event_registrations")
    .delete()
    .eq("event_id", eventId)
    .eq("user_id", userId)
    .select("user_id");
  if (error) return { error: error.message };
  if (!data?.length) {
    return { error: "You do not have permission to remove this person." };
  }
  return {};
}

/**
 * Events hosted by one community.
 *
 * Filtered by Postgres rather than by fetching the global list and discarding most of
 * it. The community tab's first version pulled 120 events to show three — fine with
 * two events in the database, a real cost once the platform has a few thousand and
 * every community page pays it.
 */
export async function fetchEventsForCommunity(
  communityId: string,
  limit = 40,
): Promise<UbEvent[]> {
  if (!supabase || !communityId) return [];
  const { data, error } = await supabase
    .from("events")
    .select("*")
    .eq("community_id", communityId)
    .is("deleted_at", null)
    .neq("admin_status", "rejected")
    .order("starts_at", { ascending: true })
    .limit(limit);
  if (error || !data) return [];
  return (data as Row[]).map(mapEventRow).filter((e) => e.adminStatus !== "suspended");
}

/**
 * Creates an event.
 *
 * The app had no way to do this. "Host an event" built a multi-line string and posted it
 * to the feed, so the event never reached the events table — it did not appear on the
 * events page, could not be RSVP'd to, and vanished down the feed like any other post.
 * The web has had createEventRemote all along; this is its counterpart.
 */
export async function createEventRow(input: {
  hostId: string;
  title: string;
  about?: string;
  category?: string;
  mode?: EventMode;
  /** yyyy-mm-dd from the date field. */
  date?: string;
  /** HH:mm from the time field. */
  time?: string;
  venue?: string;
  city?: string;
  price?: string;
  communityId?: string | null;
  coverUrl?: string | null;
}): Promise<{ eventId?: string; slug?: string; error?: string }> {
  if (!supabase) return { error: "Events are offline right now" };

  const title = input.title.trim();
  if (!title) return { error: "Give the event a name" };

  // A date with no time means the whole day; treat it as a 10am start rather than
  // midnight, which reads as "yesterday" in most timezones.
  const startsAt = (() => {
    if (!input.date) return null;
    const t = input.time?.trim() || "10:00";
    const d = new Date(`${input.date}T${t}`);
    return Number.isFinite(d.getTime()) ? d.toISOString() : null;
  })();
  if (!startsAt) return { error: "Pick a date for the event" };

  const slug = `${title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48) || "event"}-${Math.random().toString(36).slice(2, 7)}`;

  const { data, error } = await supabase
    .from("events")
    .insert({
      host_id: input.hostId,
      title,
      slug,
      description: input.about?.trim() || null,
      category: input.category?.trim() || null,
      mode: input.mode ?? "In-person",
      starts_at: startsAt,
      venue: input.venue?.trim() || null,
      city: input.city?.trim() || null,
      price: input.price?.trim() || null,
      community_id: input.communityId || null,
      cover_url: input.coverUrl || null,
      admin_status: "active",
    })
    .select("id, slug")
    .single();

  if (error || !data?.id) return { error: error?.message || "Could not create the event" };
  return { eventId: String(data.id), slug: String(data.slug || slug) };
}
