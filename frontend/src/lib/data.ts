/* ---------------------------------------------------------------------------
   Server data layer — reads the public content tables from Supabase for the
   detail routes (server components), mapping rows onto the existing UI types so
   the detail components render unchanged. Replaces the mock `findRaw` lookups.

   Anon/publishable key + RLS public-read policies; safe to call from server
   components. If Supabase is unreachable the fetchers return null / [] and the
   route falls back to a 404 rather than crashing.
--------------------------------------------------------------------------- */

import { supabase } from "@/lib/supabase/client";
import type { Business, Community, Course, EventItem } from "@/lib/mock";

type Row = Record<string, unknown>;
const s = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);
const num = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

const GRADS = [
  "from-emerald-500/25 to-teal-500/25",
  "from-sky-500/25 to-indigo-500/25",
  "from-amber-500/25 to-orange-600/25",
  "from-pink-500/25 to-rose-500/25",
  "from-violet-500/25 to-fuchsia-500/25",
  "from-cyan-500/25 to-blue-500/25",
];
function gradFor(key: string): string {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return GRADS[Math.abs(h) % GRADS.length];
}
function kFmt(v: number): string {
  if (v >= 1000) {
    const k = v / 1000;
    return `${k % 1 === 0 ? k : k.toFixed(1)}k`;
  }
  return `${v}`;
}
const rupees = (v: number) => `₹${v.toLocaleString("en-IN")}`;

/* -------------------------------- mappers -------------------------------- */

function toBusiness(r: Row): Business {
  return {
    id: s(r.id) || s(r.slug),
    slug: s(r.slug) || undefined,
    ownerId: s(r.owner_id) || undefined,
    name: s(r.name),
    category: s(r.category),
    city: s(r.city),
    response: s(r.response_time, "—"),
    years: num(r.years),
    gst: r.gst === true,
    exporter: r.exporter === true,
    blurb: s(r.blurb),
    lat: num(r.lat),
    lng: num(r.lng),
    logoUrl: s(r.logo_url) || undefined,
    coverUrl: s(r.cover_url) || undefined,
    address: s(r.address) || undefined,
    phone: s(r.phone) || undefined,
    email: s(r.email) || undefined,
    website: s(r.website) || undefined,
    verified: r.verified === true || r.gst === true,
    trustScore: num(r.trust_score) || undefined,
  };
}

const MEMBERSHIP: Record<string, Community["membership"]> = {
  public: "Public",
  approval_required: "Approval Required",
  invite_only: "Invite Only",
  paid: "Paid",
};

function toCommunity(r: Row): Community {
  const slug = s(r.slug) || s(r.id);
  const id = s(r.id) || slug;
  return {
    id,
    slug,
    name: s(r.name),
    members: kFmt(num(r.member_count)),
    category: s(r.category, "Community"),
    // `activity` / `online_count` land with migration 0007; undefined until then.
    activity: s(r.activity) || undefined,
    grad: gradFor(slug),
    type: s(r.type, "Industry"),
    blurb: s(r.blurb),
    trust: num(r.trust_score) || undefined,
    online: r.online_count != null ? kFmt(num(r.online_count)) : undefined,
    founded: s(r.founded) || undefined,
    location: s(r.location) || undefined,
    membership: MEMBERSHIP[s(r.membership)] ?? undefined,
    avatarUrl: s(r.avatar_url) || undefined,
    coverUrl: s(r.cover_url) || undefined,
    ownerId: s(r.owner_id) || undefined,
    verified: r.verified === true,
    district: s(r.district) || undefined,
  };
}

function toEvent(r: Row): EventItem {
  const at = r.starts_at ? new Date(s(r.starts_at)) : null;
  const valid = at && !Number.isNaN(at.getTime()) ? at : null;
  return {
    id: s(r.id), // real UUID — required for event_registrations
    slug: s(r.slug) || s(r.id),
    day: valid ? String(valid.getDate()).padStart(2, "0") : "—",
    month: valid ? valid.toLocaleString("en-US", { month: "short" }) : "",
    title: s(r.title),
    host: s(r.host_name),
    hostId: s(r.host_id) || undefined,
    mode: (s(r.mode) || "In-person") as EventItem["mode"],
    city: s(r.city) || undefined,
    attendees: num(r.attendee_count).toLocaleString("en-IN"),
    attendeeCount: num(r.attendee_count),
    time:
      s(r.event_time) ||
      (valid
        ? valid.toLocaleString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })
        : undefined),
    timezone: s(r.timezone) || undefined,
    venue: s(r.venue) || undefined,
    price: s(r.price) || undefined,
    capacity: s(r.capacity) || undefined,
    seatsLeft: s(r.seats_left) || undefined,
    category: s(r.category) || undefined,
    about: s(r.description) || undefined,
    startsAt: r.starts_at ? s(r.starts_at) : undefined,
    coverUrl: s(r.cover_url) || undefined,
    communityId: s(r.community_id) || undefined,
  };
}

function toCourse(r: Row): Course {
  const slug = s(r.slug) || s(r.id);
  const price = num(r.price);
  return {
    id: slug,
    title: s(r.title),
    mentor: s(r.mentor_name, "Mentor"),
    duration: s(r.duration),
    level: s(r.level),
    price: r.is_free === true || price === 0 ? "Bonus" : rupees(price),
    learners: kFmt(num(r.learner_count)),
    grad: gradFor(slug),
    // courses.cover_url existed but was dropped here, so course links had no
    // image for their preview card.
    coverUrl: s(r.cover_url) || undefined,
  };
}

/* ------------------------------- fetchers -------------------------------- */

async function slugsFrom(table: string): Promise<string[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from(table).select("slug");
  if (error || !data) return [];
  return data.map((r) => s((r as Row).slug)).filter(Boolean);
}

export const allBusinessSlugs = () => slugsFrom("businesses");
export const allCommunitySlugs = () => slugsFrom("communities");
export const allEventSlugs = () => slugsFrom("events");
export const allCourseSlugs = () => slugsFrom("courses");

export async function getCourseBySlug(slug: string): Promise<Course | null> {
  if (!supabase || !slug) return null;
  const safe = decodeURIComponent(slug).trim();
  if (!safe) return null;

  try {
    if (/^[0-9a-f-]{36}$/i.test(safe)) {
      const byId = await supabase.from("courses").select("*").eq("id", safe).maybeSingle();
      if (!byId.error && byId.data) return toCourse(byId.data as Row);
    }

    const exact = await supabase.from("courses").select("*").eq("slug", safe).maybeSingle();
    if (!exact.error && exact.data) return toCourse(exact.data as Row);

    const byTitle = await supabase.from("courses").select("*").ilike("title", safe).maybeSingle();
    if (!byTitle.error && byTitle.data) return toCourse(byTitle.data as Row);
  } catch {
    return null;
  }
  return null;
}

export async function getPublishedCourses(): Promise<Course[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("courses")
    .select("*")
    .eq("status", "published")
    .order("created_at", { ascending: false });
  if (error || !data) return [];
  return data.map((r) => toCourse(r as Row));
}

export async function getBusinessBySlug(slug: string): Promise<Business | null> {
  if (!supabase || !slug) return null;
  const safe = decodeURIComponent(slug).trim();
  if (!safe) return null;

  if (/^[0-9a-f-]{36}$/i.test(safe)) {
    const byId = await supabase.from("businesses").select("*").eq("id", safe).maybeSingle();
    if (!byId.error && byId.data) return toBusiness(byId.data as Row);
  }

  const exact = await supabase.from("businesses").select("*").eq("slug", safe).maybeSingle();
  if (!exact.error && exact.data) return toBusiness(exact.data as Row);

  const { data: rows } = await supabase
    .from("businesses")
    .select("*")
    .ilike("slug", `${safe}%`)
    .limit(12);
  if (rows?.length) {
    const best =
      rows.find((r) => s((r as Row).slug) === safe) ??
      rows.find((r) => s((r as Row).slug).startsWith(`${safe}-`)) ??
      null;
    if (best) return toBusiness(best as Row);
  }
  return null;
}

export async function getCommunityBySlug(slug: string): Promise<Community | null> {
  if (!supabase || !slug) return null;
  const safe = slug.replace(/[^a-z0-9_-]/gi, "").slice(0, 120);
  if (!safe) return null;

  // Exact slug match (preferred).
  const exact = await supabase.from("communities").select("*").eq("slug", safe).maybeSingle();
  if (!exact.error && exact.data) return toCommunity(exact.data as Row);

  // UUID id (older links / bookmarks).
  if (/^[0-9a-f-]{36}$/i.test(safe)) {
    const byId = await supabase.from("communities").select("*").eq("id", safe).maybeSingle();
    if (!byId.error && byId.data) return toCommunity(byId.data as Row);
  }

  // Soft match: slugify(name) without the short uid suffix (e.g. "hyderabad" → "hyderabad-3e3b65").
  const { data: rows } = await supabase
    .from("communities")
    .select("*")
    .ilike("slug", `${safe}%`)
    .is("deleted_at", null)
    .limit(8);
  if (rows?.length) {
    const best =
      rows.find((r) => s((r as Row).slug) === safe) ??
      rows.find((r) => s((r as Row).slug).startsWith(`${safe}-`)) ??
      null;
    if (best) return toCommunity(best as Row);
  }
  return null;
}

export async function getEventBySlug(slug: string): Promise<EventItem | null> {
  if (!supabase || !slug) return null;
  const safe = decodeURIComponent(slug).trim();
  if (!safe) return null;

  if (/^[0-9a-f-]{36}$/i.test(safe)) {
    const byId = await supabase.from("events").select("*").eq("id", safe).maybeSingle();
    if (!byId.error && byId.data) return toEvent(byId.data as Row);
  }

  const { data, error } = await supabase.from("events").select("*").eq("slug", safe).maybeSingle();
  if (!error && data) return toEvent(data as Row);

  // Fallback: match by title slug
  const { data: rows } = await supabase.from("events").select("*").limit(80);
  const want = safe.toLowerCase();
  const hit = (rows ?? []).find((r) => {
    const title = s((r as Row).title)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    return title === want || s((r as Row).slug).toLowerCase() === want;
  });
  return hit ? toEvent(hit as Row) : null;
}

/**
 * Minimal public profile for shared-link preview cards.
 *
 * The /profile/[username] route built its metadata from the URL string alone, so
 * a shared profile link previewed the raw handle with a generic description and
 * no image. `profiles` is publicly readable (p_profiles_read, migration 0002),
 * so the card can carry the real name, headline and photo.
 *
 * Accepts a uuid, a handle, or a name slug — the same keys the client route
 * resolves, so a link that opens works in the preview too.
 */
export async function getPublicProfileMeta(key: string): Promise<{
  name: string;
  handle: string;
  headline?: string;
  avatarUrl?: string;
  city?: string;
  company?: string;
} | null> {
  if (!supabase) return null;
  const want = key.trim();
  if (!want) return null;

  const cols = "id, name, handle, headline, avatar_url, city, company";
  const isUuid = /^[0-9a-f-]{36}$/i.test(want);

  const { data } = isUuid
    ? await supabase.from("profiles").select(cols).eq("id", want).maybeSingle()
    : await supabase.from("profiles").select(cols).ilike("handle", want).maybeSingle();

  const row = (data ?? null) as Row | null;
  if (!row) return null;
  return {
    name: s(row.name, "Member"),
    handle: s(row.handle),
    headline: s(row.headline) || undefined,
    avatarUrl: s(row.avatar_url) || undefined,
    city: s(row.city) || undefined,
    company: s(row.company) || undefined,
  };
}
