"use client";

import type {
  EventAdminStatus,
  EventGalleryItem,
  EventItem,
  EventOrgPartner,
} from "@/lib/mock";
import { supabase } from "@/lib/supabase/client";

type Row = Record<string, unknown>;
const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

function parseGallery(raw: unknown): EventGalleryItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === "string" && item.trim()) return { url: item.trim() };
      if (item && typeof item === "object") {
        const o = item as Record<string, unknown>;
        const url = s(o.url);
        if (!url) return null;
        return { url, label: s(o.label) || undefined };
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

function serializeOrgPartners(list?: EventOrgPartner[]) {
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

/** Map a DB row → EventItem (id is always the real UUID for registrations). */
export function mapEventRow(r: Row): EventItem {
  const at = r.starts_at ? new Date(s(r.starts_at)) : null;
  const valid = at && !Number.isNaN(at.getTime()) ? at : null;
  const slug = s(r.slug) || s(r.id);
  return {
    id: s(r.id),
    slug,
    day: valid ? String(valid.getDate()).padStart(2, "0") : "—",
    month: valid ? valid.toLocaleString("en-US", { month: "short" }) : "",
    title: s(r.title),
    host: s(r.host_name, "Host"),
    hostId: s(r.host_id) || undefined,
    mode: (s(r.mode) || "In-person") as EventItem["mode"],
    city: s(r.city) || undefined,
    attendees: n(r.attendee_count).toLocaleString("en-IN"),
    attendeeCount: n(r.attendee_count),
    time:
      s(r.event_time) ||
      (valid
        ? valid.toLocaleString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })
        : undefined),
    timezone: s(r.timezone) || "IST",
    venue: s(r.venue) || undefined,
    price: s(r.price) || "Free",
    capacity: s(r.capacity) || undefined,
    seatsLeft: s(r.seats_left) || undefined,
    category: s(r.category) || undefined,
    about: s(r.description) || undefined,
    startsAt: r.starts_at ? s(r.starts_at) : undefined,
    coverUrl: s(r.cover_url) || undefined,
    logoUrl: s(r.logo_url) || undefined,
    gallery: parseGallery(r.gallery),
    sponsors: parseOrgPartners(r.sponsors),
    partners: parseOrgPartners(r.partners),
    adminStatus: parseAdminStatus(r.admin_status),
    adminNote: s(r.admin_note) || undefined,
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
  if (!supabase) return { attendees: [], error: "Supabase not configured" };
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

/** Set own RSVP: interested | going | clear. */
export async function setEventRsvpRemote(
  eventId: string,
  status: EventRsvpStatus | null,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Supabase not configured" };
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
    const byId = await supabase.from("events").select("*").eq("id", safe).maybeSingle();
    if (!byId.error && byId.data) return { event: mapEventRow(byId.data as Row) };
  }

  const bySlug = await supabase.from("events").select("*").eq("slug", safe).maybeSingle();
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
};

export type UpdateEventInput = Partial<CreateEventInput> & {
  adminStatus?: EventAdminStatus;
  adminNote?: string | null;
};

export async function createEventRemote(input: CreateEventInput): Promise<{
  event?: EventItem;
  error?: string;
}> {
  if (!supabase) return { error: "Supabase not configured" };
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { error: "Sign in to host an event" };

  const title = input.title.trim() || "New business event";
  const slug = eventSlugFromTitle(title);
  let startsAt: string | null = null;
  if (input.date && /^\d{4}-\d{2}-\d{2}/.test(input.date)) {
    const t = (input.time || "10:00").slice(0, 5);
    const d = new Date(`${input.date}T${t}:00`);
    if (!Number.isNaN(d.getTime())) startsAt = d.toISOString();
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
  const gallery = (input.gallery || [])
    .filter((g) => g?.url)
    .map((g) => ({ url: g.url, label: g.label || null }));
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
  if (!supabase) return { error: "Supabase not configured" };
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
    body.gallery = (input.gallery || [])
      .filter((g) => g?.url)
      .map((g) => ({ url: g.url, label: g.label || null }));
  }
  if (input.sponsors !== undefined) body.sponsors = serializeOrgPartners(input.sponsors);
  if (input.partners !== undefined) body.partners = serializeOrgPartners(input.partners);
  if (input.adminStatus !== undefined) body.admin_status = input.adminStatus;
  if (input.adminNote !== undefined) body.admin_note = input.adminNote?.trim() || null;

  if (input.date !== undefined || input.time !== undefined) {
    // Recompute starts_at when date/time provided
    if (input.date && /^\d{4}-\d{2}-\d{2}/.test(input.date)) {
      const t = (input.time || "10:00").slice(0, 5);
      const d = new Date(`${input.date}T${t}:00`);
      if (!Number.isNaN(d.getTime())) body.starts_at = d.toISOString();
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
  const slug = event.slug || eventSlugFromTitle(event.title, event.id.slice(0, 8));
  return `/event/${encodeURIComponent(slug)}`;
}

/** Prefer store match by id / slug / title slug. */
export function findEventLocal(
  key: string,
  events: EventItem[],
): EventItem | null {
  const safe = decodeURIComponent(key || "").trim().toLowerCase();
  if (!safe) return null;
  return (
    events.find((e) => e.id === key || e.id.toLowerCase() === safe) ||
    events.find((e) => (e.slug || "").toLowerCase() === safe) ||
    events.find(
      (e) =>
        e.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "") === safe,
    ) ||
    null
  );
}

/**
 * Soft-delete an event (host or platform admin).
 * Cascades are preserved for hard-delete path if soft update fails.
 */
export async function deleteEventRemote(eventId: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Supabase not configured" };
  if (!eventId || !/^[0-9a-f-]{36}$/i.test(eventId)) {
    return { error: "Invalid event id" };
  }

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user?.id) return { error: "Sign in required" };

  // Soft delete first (preferred)
  const { data: softRow, error: softErr } = await supabase
    .from("events")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", eventId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (!softErr && softRow) return {};

  // Fallback hard delete if soft column/update blocked or no row returned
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
  if (!supabase) return { data: null, error: "Supabase not configured" };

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

export function subscribeAdminEvents(onChange: () => void): () => void {
  if (!supabase) return () => {};
  const ch = supabase
    .channel("admin-events-live")
    .on("postgres_changes", { event: "*", schema: "public", table: "events" }, () => onChange())
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "event_registrations" },
      () => onChange(),
    )
    .subscribe();
  return () => {
    void supabase?.removeChannel(ch);
  };
}
