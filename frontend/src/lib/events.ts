"use client";

import type {
  EventAdminStatus,
  EventGalleryItem,
  EventItem,
  EventOrgPartner,
} from "@/lib/mock";
import { parseEventGallery, serializeEventGallery } from "@/lib/event-gallery";
import { supabase } from "@/lib/supabase/client";
import { readAudience } from "@/lib/uniklife";

type Row = Record<string, unknown>;
const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

function parseGallery(raw: unknown): EventGalleryItem[] {
  return parseEventGallery(raw);
}

export function parseOrgPartners(raw: unknown): EventOrgPartner[] {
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

export function serializeOrgPartners(list?: EventOrgPartner[]) {
  return (list || [])
    .filter((p) => p.name?.trim())
    .map((p) => ({
      name: p.name.trim(),
      tier: p.tier?.trim() || null,
      blurb: p.blurb?.trim() || null,
      logo_url: p.logoUrl?.trim() || null,
      website: p.website?.trim() || null,
    }));
}

function parseAdminStatus(raw: unknown): EventAdminStatus {
  const v = s(raw, "active");
  if (v === "pending" || v === "suspended" || v === "rejected") return v;
  return "active";
}

export function eventSlugFromTitle(title: string, suffix?: string): string {
  const base = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const tail =
    suffix ||
    (typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Date.now().toString(36));
  return `${base || "event"}-${tail}`;
}

/** Normalize DB / free-text mode into the two UI buckets. */
export function normalizeEventMode(raw: unknown): EventItem["mode"] {
  const v = s(raw).trim().toLowerCase();
  if (!v) return "In-person";
  if (v === "online" || v === "virtual" || v === "webinar" || v.includes("online")) {
    return "Online";
  }
  return "In-person";
}

/** Map a DB row → EventItem (id is always the real UUID for registrations). */
export function mapEventRow(r: Row): EventItem {
  const startsRaw = r.starts_at ? s(r.starts_at) : "";
  const at = startsRaw ? new Date(startsRaw) : null;
  const valid = at && !Number.isNaN(at.getTime()) ? at : null;
  const slug = s(r.slug) || s(r.id);
  const eventTime = s(r.event_time).trim();
  const tzLabel = s(r.timezone) || "IST";
  const iana = eventTimeZoneId(tzLabel);
  // Calendar parts in the event timezone (not browser-local / UTC) so badge
  // and “When” stay aligned with countdown + IST labels.
  const day = valid
    ? valid.toLocaleString("en-GB", { timeZone: iana, day: "2-digit" })
    : "—";
  const month = valid
    ? valid.toLocaleString("en-US", { timeZone: iana, month: "short" })
    : "";
  const timeFromStart = valid
    ? valid.toLocaleTimeString("en-IN", {
        timeZone: iana,
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      })
    : undefined;
  return {
    id: s(r.id),
    slug,
    day,
    month,
    audience: readAudience(r),
    isPublished: r.is_published !== false,
    title: s(r.title) || "Untitled event",
    host: s(r.host_name, "Host") || "Host",
    hostId: s(r.host_id) || undefined,
    mode: normalizeEventMode(r.mode),
    city: s(r.city) || undefined,
    attendees: n(r.attendee_count).toLocaleString("en-IN"),
    attendeeCount: n(r.attendee_count),
    time: eventTime || timeFromStart,
    timezone: tzLabel,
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
    adminStatus: parseAdminStatus(r.admin_status),
    adminNote: s(r.admin_note) || undefined,
    communityId: s(r.community_id) || undefined,
  };
}

export type EventRsvpStatus = "interested" | "going";

export type EventAttendee = {
  userId: string;
  status: EventRsvpStatus;
  name: string;
  email?: string;
  company?: string;
  city?: string;
  avatarUrl?: string;
  createdAt?: string;
};

/** Host / staff: list people interested or going. */
export async function fetchEventAttendees(
  eventId: string,
): Promise<{ attendees: EventAttendee[]; error?: string }> {
  if (!supabase) return { attendees: [], error: "Service unavailable" };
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
    .select("id, name, email, company, city, avatar_url")
    .in("id", ids);

  const byId = new Map(
    (profiles ?? []).map((p) => [s((p as Row).id), p as Row]),
  );

  const attendees: EventAttendee[] = regs.map((r) => {
    const row = r as Row;
    const uid = s(row.user_id);
    const p = byId.get(uid) ?? {};
    const st = s(row.status, "going");
    return {
      userId: uid,
      status: st === "interested" ? "interested" : "going",
      name: s(p.name, "Member"),
      email: s(p.email) || undefined,
      company: s(p.company) || undefined,
      city: s(p.city) || undefined,
      avatarUrl: s(p.avatar_url) || undefined,
      createdAt: s(row.created_at) || undefined,
    };
  });

  return { attendees };
}

export type EventGoingPreview = {
  userId: string;
  name: string;
  avatarUrl?: string;
};

/** Public-facing faces of people going — names and avatars, no emails. */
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

export type EventGuestImportResult = {
  added: number;
  already: number;
  missing: string[];
  error?: string;
};

/**
 * Host / staff: register existing members as going.
 * Keys are email, @handle or profile uuid — unknown keys come back in missing.
 */
export async function importEventGuests(
  eventId: string,
  keys: string[],
): Promise<EventGuestImportResult> {
  if (!supabase) return { added: 0, already: 0, missing: [], error: "Service unavailable" };
  if (!eventId || !/^[0-9a-f-]{36}$/i.test(eventId)) {
    return { added: 0, already: 0, missing: [], error: "Invalid event" };
  }
  const cleaned = keys.map((k) => k.trim()).filter(Boolean);
  if (!cleaned.length) {
    return { added: 0, already: 0, missing: [], error: "Add at least one email, handle or member." };
  }
  const { data, error } = await supabase.rpc("p_import_event_guests", {
    p_event_id: eventId,
    p_keys: cleaned,
  });
  if (error) return { added: 0, already: 0, missing: [], error: error.message };
  const row = (data ?? {}) as Row;
  if (row.ok === false) {
    return {
      added: n(row.added),
      already: n(row.already),
      missing: Array.isArray(row.missing) ? row.missing.map((x) => s(x)).filter(Boolean) : [],
      error: s(row.error) || "Import failed",
    };
  }
  return {
    added: n(row.added),
    already: n(row.already),
    missing: Array.isArray(row.missing) ? row.missing.map((x) => s(x)).filter(Boolean) : [],
  };
}

/**
 * Remove one person's registration — the host striking someone off their event.
 *
 * Different from setEventRsvpRemote(id, null), which can only remove the CALLER.
 * This targets another user and relies on the host clause added to p_evreg_delete
 * in migration 0092.
 *
 * The returned row count is checked, not just the error. RLS filtering a DELETE
 * down to zero rows is not an error — PostgREST answers with success and an empty
 * result — so without this a host lacking permission would get a confirmation and
 * no change.
 */
export async function removeEventAttendee(
  eventId: string,
  userId: string,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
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

/** Set own RSVP: interested | going | clear. */
export async function setEventRsvpRemote(
  eventId: string,
  status: EventRsvpStatus | null,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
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
    {
      event_id: eventId,
      user_id: uid,
      status,
    },
    { onConflict: "event_id,user_id" },
  );
  return error ? { error: error.message } : {};
}

export async function fetchEventByKey(key: string): Promise<{
  event: EventItem | null;
  error?: string;
}> {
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

  // Title-ish slug without unique suffix (demo / legacy links)
  const { data: rows } = await supabase
    .from("events")
    .select("*")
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

export type CreateEventInput = {
  title: string;
  date?: string;
  time?: string;
  mode?: "Online" | "In-person";
  city?: string;
  venue?: string;
  price?: string;
  capacity?: string;
  category?: string;
  about?: string;
  timezone?: string;
  coverUrl?: string;
  logoUrl?: string;
  gallery?: EventGalleryItem[];
  sponsors?: EventOrgPartner[];
  partners?: EventOrgPartner[];
  /** Post this event into a community (community-scoped event). */
  communityId?: string;
};

export type UpdateEventInput = Partial<CreateEventInput> & {
  adminStatus?: EventAdminStatus;
  adminNote?: string | null;
};

export async function createEventRemote(input: CreateEventInput): Promise<{
  event?: EventItem;
  error?: string;
}> {
  if (!supabase) return { error: "Service unavailable" };
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { error: "Sign in to host an event" };

  const title = input.title.trim() || "New business event";
  const slug = eventSlugFromTitle(title);
  let startsAt: string | null = null;
  if (input.date && /^\d{4}-\d{2}-\d{2}/.test(input.date)) {
    const d = parseEventWallClock(
      input.date,
      input.time || "10:00",
      input.timezone || "IST",
    );
    if (d) startsAt = d.toISOString();
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("name, company")
    .eq("id", uid)
    .maybeSingle();
  const hostName =
    s((profile as Row | null)?.company) ||
    s((profile as Row | null)?.name) ||
    auth.user?.email?.split("@")[0] ||
    "Host";

  const mode = input.mode || "In-person";
  const gallery = serializeEventGallery(input.gallery);
  const row = {
    host_id: uid,
    host_name: hostName,
    title,
    slug,
    description: input.about?.trim() || null,
    starts_at: startsAt,
    mode,
    city: mode === "Online" ? null : input.city?.trim() || null,
    event_time: input.time?.trim() || null,
    timezone: input.timezone || "IST",
    venue: mode === "Online" ? null : input.venue?.trim() || null,
    price: input.price?.trim() || "Free",
    capacity: input.capacity?.trim() || null,
    seats_left: input.capacity?.trim() || null,
    category: input.category?.trim() || "Meetup",
    attendee_count: 0,
    cover_url: input.coverUrl?.trim() || null,
    logo_url: input.logoUrl?.trim() || null,
    gallery,
    sponsors: serializeOrgPartners(input.sponsors),
    partners: serializeOrgPartners(input.partners),
    admin_status: "active",
    // null => ordinary public event; set => community-scoped
    community_id: input.communityId?.trim() || null,
  };

  const { data, error } = await supabase.from("events").insert(row).select("*").single();
  if (error || !data) return { error: error?.message || "Could not create event" };

  const event = mapEventRow(data as Row);

  // Host is registered as going by default
  await supabase.from("event_registrations").insert({
    event_id: event.id,
    user_id: uid,
    status: "going",
  });

  return { event: { ...event, attendees: "1", attendeeCount: 1 } };
}

/** Host (or staff) updates event details + media. */
export async function updateEventRemote(
  eventId: string,
  input: UpdateEventInput,
): Promise<{ event?: EventItem; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  if (!eventId || !/^[0-9a-f-]{36}$/i.test(eventId)) return { error: "Invalid event id" };

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user?.id) return { error: "Sign in required" };

  const body: Record<string, unknown> = {};
  if (input.title !== undefined) body.title = input.title.trim() || "Event";
  if (input.about !== undefined) body.description = input.about.trim() || null;
  if (input.mode !== undefined) body.mode = input.mode;
  if (input.city !== undefined) body.city = input.mode === "Online" ? null : input.city?.trim() || null;
  if (input.venue !== undefined) body.venue = input.mode === "Online" ? null : input.venue?.trim() || null;
  if (input.time !== undefined) body.event_time = input.time?.trim() || null;
  if (input.timezone !== undefined) body.timezone = input.timezone || "IST";
  if (input.price !== undefined) body.price = input.price?.trim() || "Free";
  if (input.capacity !== undefined) {
    body.capacity = input.capacity?.trim() || null;
    body.seats_left = input.capacity?.trim() || null;
  }
  if (input.category !== undefined) body.category = input.category?.trim() || "Meetup";
  if (input.coverUrl !== undefined) body.cover_url = input.coverUrl?.trim() || null;
  if (input.logoUrl !== undefined) body.logo_url = input.logoUrl?.trim() || null;
  if (input.gallery !== undefined) {
    body.gallery = serializeEventGallery(input.gallery);
  }
  if (input.sponsors !== undefined) body.sponsors = serializeOrgPartners(input.sponsors);
  if (input.partners !== undefined) body.partners = serializeOrgPartners(input.partners);
  if (input.adminStatus !== undefined) body.admin_status = input.adminStatus;
  if (input.adminNote !== undefined) body.admin_note = input.adminNote?.trim() || null;

  if (input.date !== undefined || input.time !== undefined) {
    // Recompute starts_at in the event timezone (not browser-local).
    if (input.date && /^\d{4}-\d{2}-\d{2}/.test(input.date)) {
      const tz =
        (input.timezone as string | undefined) ||
        (body.timezone as string | undefined) ||
        "IST";
      const d = parseEventWallClock(
        input.date,
        input.time || "10:00",
        tz,
      );
      if (d) body.starts_at = d.toISOString();
    } else if (input.date === "" || input.date === null) {
      body.starts_at = null;
    }
  }

  if (Object.keys(body).length === 0) return { error: "Nothing to update" };

  const { data, error } = await supabase
    .from("events")
    .update(body)
    .eq("id", eventId)
    .select("*")
    .maybeSingle();

  if (error) return { error: error.message };
  if (!data) return { error: "Event not found or you cannot edit it" };
  return { event: mapEventRow(data as Row) };
}

/** Staff-only moderation: verify, suspend, reject. */
export async function setEventAdminStatus(
  eventId: string,
  status: EventAdminStatus,
  note?: string,
): Promise<{ event?: EventItem; error?: string }> {
  return updateEventRemote(eventId, {
    adminStatus: status,
    adminNote: note ?? null,
  });
}

export function eventPath(event: Pick<EventItem, "id" | "slug" | "title">): string {
  const id = (event.id || "").trim();
  const title = (event.title || "").trim() || "event";
  const slug =
    (event.slug || "").trim() ||
    eventSlugFromTitle(title, id ? id.slice(0, 8) : undefined);
  return `/event/${encodeURIComponent(slug)}`;
}

/* ── Date + countdown helpers ─────────────────────────────────────────────── */

export type EventDateFields = Pick<
  EventItem,
  "startsAt" | "day" | "month" | "time" | "timezone"
>;

/**
 * Map product timezone labels → IANA zone for Intl / wall-clock math.
 * Default is India (Asia/Kolkata) — product is IST-first.
 */
export function eventTimeZoneId(tz?: string | null): string {
  const raw = (tz || "IST").trim();
  const u = raw.toUpperCase();
  if (
    u === "IST" ||
    u === "INDIA" ||
    u === "IN" ||
    u === "ASIA/KOLKATA" ||
    u === "ASIA/CALCUTTA"
  ) {
    return "Asia/Kolkata";
  }
  if (raw.includes("/")) return raw;
  return "Asia/Kolkata";
}

/** UTC offset minutes for a zone at a given UTC instant (e.g. IST → 330). */
function timeZoneOffsetMinutes(iana: string, atUtcMs: number): number {
  try {
    const dtf = new Intl.DateTimeFormat("en-US", {
      timeZone: iana,
      timeZoneName: "shortOffset",
      hour: "2-digit",
    });
    const name =
      dtf.formatToParts(new Date(atUtcMs)).find((p) => p.type === "timeZoneName")
        ?.value || "";
    // "GMT+5:30" | "GMT+5" | "GMT"
    const m = name.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/i);
    if (!m) {
      if (/GMT/i.test(name) && !/[+-]/.test(name)) return 0;
      // Fallback known zones
      if (iana === "Asia/Kolkata") return 330;
      return 0;
    }
    const sign = m[1] === "-" ? -1 : 1;
    const hh = Number(m[2]) || 0;
    const mm = Number(m[3] || 0);
    return sign * (hh * 60 + mm);
  } catch {
    return iana === "Asia/Kolkata" ? 330 : 0;
  }
}

/**
 * Parse a wall-clock date + time in the event timezone into a real UTC Date.
 * Fixes `new Date("2026-08-05T10:00:00")` which used the *browser* zone while
 * the UI labeled the event as IST — that skewed countdown vs displayed time.
 */
export function parseEventWallClock(
  dateYmd: string,
  timeHm: string,
  tz?: string | null,
): Date | null {
  if (!dateYmd || !/^\d{4}-\d{2}-\d{2}/.test(dateYmd)) return null;
  const t = (timeHm || "10:00").trim().slice(0, 5);
  const [ys, ms, ds] = dateYmd.slice(0, 10).split("-");
  const [hs, mins] = t.split(":");
  const y = Number(ys);
  const mo = Number(ms);
  const d = Number(ds);
  const h = Number(hs);
  const mi = Number(mins);
  if (![y, mo, d, h, mi].every((n) => Number.isFinite(n))) return null;

  const iana = eventTimeZoneId(tz);
  // Treat components as UTC first, then subtract zone offset so wall clock
  // matches the event timezone (iterate once for DST-safe zones).
  let guess = Date.UTC(y, mo - 1, d, h, mi, 0);
  for (let i = 0; i < 2; i++) {
    const off = timeZoneOffsetMinutes(iana, guess);
    guess = Date.UTC(y, mo - 1, d, h, mi, 0) - off * 60_000;
  }
  const out = new Date(guess);
  return Number.isNaN(out.getTime()) ? null : out;
}

/** Parse start instant from startsAt (ISO preferred). */
export function parseEventStart(event: EventDateFields): Date | null {
  if (event.startsAt) {
    const d = new Date(event.startsAt);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
}

/** Day / month / year for badges — always in the event timezone. */
export function eventDateParts(event: EventDateFields): {
  day: string;
  month: string;
  year: string;
} {
  const d = parseEventStart(event);
  const iana = eventTimeZoneId(event.timezone);
  if (d) {
    return {
      day: d.toLocaleString("en-GB", { timeZone: iana, day: "2-digit" }),
      month: d.toLocaleString("en-US", { timeZone: iana, month: "short" }),
      year: d.toLocaleString("en-GB", { timeZone: iana, year: "numeric" }),
    };
  }
  const day = (event.day || "").trim();
  const month = (event.month || "").trim();
  return {
    day: day && day !== "—" ? day.padStart(2, "0") : "—",
    month: month || "—",
    year: "",
  };
}

function formatInEventTz(
  d: Date,
  timezone: string | undefined,
  opts: Intl.DateTimeFormatOptions,
): string {
  return d.toLocaleString("en-IN", {
    timeZone: eventTimeZoneId(timezone),
    ...opts,
  });
}

/** Weekday in the event timezone, for the calendar card. */
export function formatEventWeekday(event: EventDateFields): string {
  const d = parseEventStart(event);
  if (!d) return "";
  return formatInEventTz(d, event.timezone, { weekday: "long" });
}

/** Full human “when” for detail facts (date · time · tz) — event TZ, not browser. */
export function formatEventWhen(event: EventDateFields): string {
  const d = parseEventStart(event);
  const tz = (event.timezone || "IST").trim();

  if (d) {
    const date = formatInEventTz(d, tz, {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    // Prefer wall time from ISO in event TZ so stamp + When + countdown match.
    const time = formatInEventTz(d, tz, {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
    return [date, time, tz].filter(Boolean).join(" · ");
  }

  const parts = eventDateParts(event);
  const dateLabel =
    parts.day !== "—" && parts.month !== "—"
      ? `${parts.day} ${parts.month}${parts.year ? ` ${parts.year}` : ""}`
      : "";
  const time = (event.time || "").trim();
  const joined = [dateLabel, time, dateLabel || time ? tz : ""].filter(Boolean).join(" · ");
  return joined || "Date TBA";
}

/** Short line for cards: "24 Jul · 10:00 AM" in event timezone. */
export function formatEventWhenShort(event: EventDateFields): string {
  const d = parseEventStart(event);
  const tz = event.timezone;
  if (d) {
    const date = formatInEventTz(d, tz, { day: "numeric", month: "short" });
    const time = formatInEventTz(d, tz, {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
    return [date, time].filter(Boolean).join(" · ");
  }
  const parts = eventDateParts(event);
  if (parts.day === "—" && parts.month === "—") {
    return (event.time || "").trim() || "Date TBA";
  }
  return [`${parts.day} ${parts.month}`, event.time].filter(Boolean).join(" · ");
}

export type EventCountdownStatus = "upcoming" | "live" | "ended" | "tba";

export type EventCountdownState = {
  status: EventCountdownStatus;
  totalMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  /** Short chip label e.g. "3d 4h" or "Happening now" */
  label: string;
  /** Longer sentence for detail page */
  headline: string;
};

const LIVE_WINDOW_MS = 3 * 60 * 60 * 1000; // treat as live for 3h after start
const MS_DAY = 86_400_000;
const MS_HOUR = 3_600_000;
const MS_MIN = 60_000;

/**
 * Absolute remaining time until startsAt (UTC ms).
 * Days are full 24h blocks — e.g. 14d 18h means ~14.75 days left, not
 * “calendar days until the date” (that would ignore the start time-of-day).
 */
export function getEventCountdown(
  startsAt: string | null | undefined,
  nowMs: number = Date.now(),
): EventCountdownState {
  const empty = (status: EventCountdownStatus, label: string, headline: string): EventCountdownState => ({
    status,
    totalMs: 0,
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
    label,
    headline,
  });

  if (!startsAt) return empty("tba", "Date TBA", "Start date not set yet");

  const start = new Date(startsAt).getTime();
  if (Number.isNaN(start)) return empty("tba", "Date TBA", "Start date not set yet");

  const diff = start - nowMs;

  if (diff <= 0 && diff > -LIVE_WINDOW_MS) {
    return empty("live", "Live now", "This event is happening now");
  }
  if (diff <= -LIVE_WINDOW_MS) {
    return empty("ended", "Ended", "This event has ended");
  }

  const totalMs = diff;
  // Integer breakdown of remaining duration (no float drift).
  const days = Math.floor(totalMs / MS_DAY);
  const hours = Math.floor((totalMs % MS_DAY) / MS_HOUR);
  const minutes = Math.floor((totalMs % MS_HOUR) / MS_MIN);
  const seconds = Math.floor((totalMs % MS_MIN) / 1000);

  let label: string;
  if (days > 0) label = `${days}d ${hours}h`;
  else if (hours > 0) label = `${hours}h ${minutes}m`;
  else if (minutes > 0) label = `${minutes}m ${seconds}s`;
  else label = `${seconds}s`;

  const headline =
    days > 0
      ? `${days} day${days === 1 ? "" : "s"} ${hours}h ${minutes}m left`
      : hours > 0
        ? `${hours}h ${minutes}m ${seconds}s left`
        : `${minutes}m ${seconds}s left`;

  return {
    status: "upcoming",
    totalMs,
    days,
    hours,
    minutes,
    seconds,
    label,
    headline,
  };
}

/** Prefer store match by id / slug / title slug. */
export function findEventLocal(
  key: string,
  events: EventItem[],
): EventItem | null {
  const safe = decodeURIComponent(key || "").trim().toLowerCase();
  if (!safe || !events?.length) return null;
  return (
    events.find((e) => e.id === key || (e.id || "").toLowerCase() === safe) ||
    events.find((e) => (e.slug || "").toLowerCase() === safe) ||
    events.find((e) => {
      const t = (e.title || "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      return t === safe;
    }) ||
    null
  );
}

/**
 * Soft-delete an event (host or platform admin).
 * Cascades are preserved for hard-delete path if soft update fails.
 */
export async function deleteEventRemote(eventId: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  if (!eventId || !/^[0-9a-f-]{36}$/i.test(eventId)) {
    return { error: "Invalid event id" };
  }

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user?.id) return { error: "Sign in required" };

  /**
   * Soft delete, counting affected rows rather than reading one back.
   *
   * This used to end in .select("id").maybeSingle() and treat "no row returned"
   * as failure, falling through to a hard delete. The row it asks for is the one
   * it just marked deleted, and p_event_read hides deleted rows — so the soft
   * delete only worked because a second policy granted SELECT as a side effect.
   * Tightening that policy would have silently made every deletion permanent.
   */
  const { error: softErr, count } = await supabase
    .from("events")
    .update({ deleted_at: new Date().toISOString() }, { count: "exact" })
    .eq("id", eventId)
    .is("deleted_at", null);

  if (!softErr) {
    // Matching nothing means it was already deleted. The only other way to match
    // nothing is RLS filtering it out, and the delete control is only shown to
    // people that policy admits — so leaving the row is the safe reading. The
    // old code destroyed it instead, which cannot be undone.
    void count;
    return {};
  }

  // Only a genuine error falls back to a hard delete.
  const { error: hardErr } = await supabase.from("events").delete().eq("id", eventId);
  if (hardErr) {
    return {
      error:
        hardErr.message ||
        softErr?.message ||
        "Could not delete — only the host or a platform admin can remove this event",
    };
  }
  return {};
}

export type EventRegRow = {
  eventId: string;
  userId: string;
  createdAt: string;
  userName?: string;
  userEmail?: string;
};

export type AdminEventsSnapshot = {
  refreshedAt: string;
  events: EventItem[];
  registrations: EventRegRow[];
  totalEvents: number;
  totalRegistrations: number;
  onlineEvents: number;
  inPersonEvents: number;
  upcomingEvents: number;
  pastEvents: number;
  regsLast7: number;
  regsPrev7: number;
  regsDeltaPct: number | null;
  dailyRegs: { day: string; label: string; count: number }[];
  topEvents: { id: string; title: string; host: string; regs: number; mode: string }[];
  byCategory: { category: string; count: number }[];
};

function dayLabel(isoDay: string): string {
  const d = new Date(`${isoDay}T12:00:00Z`);
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

/** Full platform events analytics for admin (requires is_platform_admin RLS). */
export async function fetchAdminEventsAnalytics(): Promise<{
  data: AdminEventsSnapshot | null;
  error?: string;
}> {
  if (!supabase) return { data: null, error: "Service unavailable" };

  const [{ data: eventRows, error: eErr }, { data: regRows, error: rErr }] = await Promise.all([
    supabase
      .from("events")
      .select("*")
      .is("deleted_at", null)
      .order("starts_at", { ascending: true, nullsFirst: false })
      .limit(500),
    supabase
      .from("event_registrations")
      .select("event_id, user_id, created_at")
      .order("created_at", { ascending: false })
      .limit(5000),
  ]);

  if (eErr) return { data: null, error: eErr.message };
  if (rErr) return { data: null, error: rErr.message };

  const events = (eventRows ?? []).map((r) => mapEventRow(r as Row));
  const registrations: EventRegRow[] = (regRows ?? []).map((r) => {
    const row = r as Row;
    return {
      eventId: s(row.event_id),
      userId: s(row.user_id),
      createdAt: s(row.created_at),
    };
  });

  // Optional names for recent registrations
  const recentUserIds = [...new Set(registrations.slice(0, 40).map((r) => r.userId))].filter(Boolean);
  if (recentUserIds.length) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, name, email")
      .in("id", recentUserIds);
    const pmap = new Map(
      (profiles ?? []).map((p) => [s((p as Row).id), p as Row]),
    );
    for (const reg of registrations.slice(0, 40)) {
      const p = pmap.get(reg.userId);
      if (p) {
        reg.userName = s(p.name) || undefined;
        reg.userEmail = s(p.email) || undefined;
      }
    }
  }

  const now = Date.now();
  const weekAgo = now - 7 * 86400000;
  const twoWeeksAgo = now - 14 * 86400000;

  let regsLast7 = 0;
  let regsPrev7 = 0;
  const dailyMap = new Map<string, number>();
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - i);
    dailyMap.set(d.toISOString().slice(0, 10), 0);
  }
  for (const r of registrations) {
    const t = new Date(r.createdAt).getTime();
    if (Number.isNaN(t)) continue;
    if (t >= weekAgo) regsLast7++;
    else if (t >= twoWeeksAgo) regsPrev7++;
    const day = r.createdAt.slice(0, 10);
    if (dailyMap.has(day)) dailyMap.set(day, (dailyMap.get(day) || 0) + 1);
  }

  const regsByEvent = new Map<string, number>();
  for (const r of registrations) {
    regsByEvent.set(r.eventId, (regsByEvent.get(r.eventId) || 0) + 1);
  }

  const topEvents = events
    .map((e) => ({
      id: e.id,
      title: e.title,
      host: e.host,
      regs: regsByEvent.get(e.id) ?? e.attendeeCount ?? 0,
      mode: e.mode,
    }))
    .sort((a, b) => b.regs - a.regs)
    .slice(0, 8);

  const catMap = new Map<string, number>();
  for (const e of events) {
    const c = e.category || "Uncategorized";
    catMap.set(c, (catMap.get(c) || 0) + 1);
  }
  const byCategory = [...catMap.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);

  const upcomingEvents = events.filter((e) => {
    if (!e.startsAt) return true;
    return new Date(e.startsAt).getTime() >= now - 86400000;
  }).length;
  const pastEvents = events.length - upcomingEvents;

  const regsDeltaPct =
    regsPrev7 === 0
      ? regsLast7 > 0
        ? 100
        : null
      : Math.round(((regsLast7 - regsPrev7) / regsPrev7) * 100);

  return {
    data: {
      refreshedAt: new Date().toISOString(),
      events,
      registrations,
      totalEvents: events.length,
      totalRegistrations: registrations.length,
      onlineEvents: events.filter((e) => e.mode === "Online").length,
      inPersonEvents: events.filter((e) => e.mode === "In-person").length,
      upcomingEvents,
      pastEvents,
      regsLast7,
      regsPrev7,
      regsDeltaPct,
      dailyRegs: [...dailyMap.entries()].map(([day, count]) => ({
        day,
        label: dayLabel(day),
        count,
      })),
      topEvents,
      byCategory,
    },
  };
}

/**
 * Admin events screen refresh. Was an unfiltered realtime subscription on
 * events + event_registrations (every RSVP on the platform woke every open
 * admin tab); now a ~30s ±20% poll while visible, plus focus.
 */
export function subscribeAdminEvents(onChange: () => void): () => void {
  if (!supabase || typeof window === "undefined") return () => {};
  let stopped = false;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  const poll = () => {
    pollTimer = setTimeout(() => {
      if (stopped) return;
      if (document.visibilityState === "visible") onChange();
      poll();
    }, Math.round(30_000 * (0.8 + Math.random() * 0.4)));
  };
  poll();
  const onFocus = () => onChange();
  window.addEventListener("focus", onFocus);
  return () => {
    stopped = true;
    if (pollTimer) clearTimeout(pollTimer);
    window.removeEventListener("focus", onFocus);
  };
}
