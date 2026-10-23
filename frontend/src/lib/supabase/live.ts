"use client";

/* ---------------------------------------------------------------------------
   Live data layer — pulls public content tables from Supabase into the
   client store and keeps them fresh over Realtime.

   Design:
   • Events / communities map from cloud rows only (no seed title merges).
   • Other mappers may still use seed for presentation extras where needed.
   • If the schema isn't applied yet, the first fetch fails and content stays
     empty until cloud is available.
   • Writes stay optimistic where needed; reads are live.
--------------------------------------------------------------------------- */

import {
  type Business,
  type Community,
  type Course,
  type EventItem,
  type Notice,
  type Person,
} from "../mock";
import {
  applyRemote,
  applyRemoteFeedPromo,
  applyRemoteMobileConfig,
  applySessionBusiness,
  applySessionProfile,
  clearSessionIdentity,
  noticeCutoffIso,
  setAuthUser,
  setCurrency,
  setLocale,
  setNativeLang,
  setPlan,
  hydrateMessaging,
  type FeedPost,
} from "../store";
import { loadUserSubscription } from "../monetization";
import type { PlanId } from "../plans";
import { supabase } from "./client";
import { parseBusinessHours } from "../business-hours";

type Row = Record<string, unknown>;
const s = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

const GRADS = [
  "from-emerald-500/25 to-teal-500/25",
  "from-sky-500/25 to-indigo-500/25",
  "from-amber-500/25 to-orange-600/25",
  "from-pink-500/25 to-rose-500/25",
  "from-violet-500/25 to-fuchsia-500/25",
  "from-cyan-500/25 to-blue-500/25",
];

/* Initial app boot must stay small. Directory-style screens can load further
   pages on demand; pulling unbounded tables on every route made the first tap
   wait behind thousands of rows and their client-side mappers. */
const INITIAL_LIMITS = {
  businesses: 60,
  /**
   * Communities is a directory, not a sample.
   *
   * At 40 the page silently showed 40 of 59 — and because the slice is ordered
   * oldest-first, the 19 it dropped were whole districts, so Telangana read as
   * 14 districts instead of 33. A directory that quietly omits rows is worse
   * than a slow one: nobody can tell their district is missing rather than
   * absent. These rows are small (a name, a district, counts), so the whole
   * list is affordable; 1000 covers every district in India with room to spare.
   */
  communities: 1000,
  courses: 30,
  events: 30,
  /**
   * The feed's candidate pool, not a page size.
   *
   * This was 20, and everything downstream inherited that ceiling: For You and
   * Trending can only rank what they are handed, so "every post gets shown"
   * was false at the data layer no matter what the ranker did. With 50 posts
   * live, members were seeing 20 of them and the other 30 were unreachable
   * from the feed entirely.
   *
   * The order matters as much as the number. Newest-first means the cut always
   * falls on the OLDEST rows, so the seven-day window that owns the top of the
   * feed is never the part that gets truncated — only deep backfill is.
   *
   * 200 is headroom, not a limit anyone should hit soon. Past that the feed
   * needs real pagination rather than a bigger constant; see the note in
   * @/lib/feed-rank about the candidate pool.
   */
  posts: 200,
  /** Bookmarks are fetched on top of the feed page, so this can be generous. */
  savedPosts: 100,
  profiles: 24,
  notifications: 50,
  comments: 80,
} as const;

function kFmt(v: number): string {
  if (v >= 1000) {
    const k = v / 1000;
    return `${k % 1 === 0 ? k : k.toFixed(1)}k`;
  }
  return `${v}`;
}

const rupees = (v: number) => `₹${v.toLocaleString("en-IN")}`;

/* ------------------------------ row mappers ------------------------------ */

function mapBusinesses(rows: Row[]): Business[] {
  return rows.map((r) => {
    const latRaw = r.lat;
    const lngRaw = r.lng;
    const lat =
      typeof latRaw === "number" && Number.isFinite(latRaw)
        ? latRaw
        : latRaw != null && latRaw !== ""
          ? Number(latRaw)
          : 0;
    const lng =
      typeof lngRaw === "number" && Number.isFinite(lngRaw)
        ? lngRaw
        : lngRaw != null && lngRaw !== ""
          ? Number(lngRaw)
          : 0;
    const hours =
      r.hours && typeof r.hours === "object" ? parseBusinessHours(r.hours) : undefined;
    return {
      id: s(r.id) || s(r.slug),
      slug: s(r.slug) || undefined,
      ownerId: s(r.owner_id) || undefined,
      name: s(r.name),
      category: s(r.category),
      city: s(r.city),
      district: s(r.district) || undefined,
      response: s(r.response_time, "—"),
      years: n(r.years),
      gst: r.gst === true,
      exporter: r.exporter === true,
      blurb: s(r.blurb),
      lat: Number.isFinite(lat) ? lat : 0,
      lng: Number.isFinite(lng) ? lng : 0,
      logoUrl: s(r.logo_url) || undefined,
      coverUrl: s(r.cover_url) || undefined,
      address: s(r.address) || undefined,
      hours,
      phone: s(r.phone) || undefined,
      email: s(r.email) || undefined,
      website: s(r.website) || undefined,
      verified: r.verified === true || r.gst === true,
      trustScore: n(r.trust_score) || undefined,
      approximate:
        !!r.metadata &&
        typeof r.metadata === "object" &&
        (r.metadata as Row).location_source === "city_centre",
    };
  });
}

const MEMBERSHIP: Record<string, Community["membership"]> = {
  public: "Public",
  approval_required: "Approval Required",
  invite_only: "Invite Only",
  paid: "Paid",
};

function mapCommunities(rows: Row[]): Community[] {
  return rows.map((r, i) => {
    const slug = s(r.slug) || s(r.id);
    // Never merge seed/mock communities by name — that polluted real rows
    // (e.g. "Hyderabad" picking up "Hyderabad Business Network" demo copy).
    return {
      id: s(r.id),
      slug,
      name: s(r.name),
      members: kFmt(n(r.member_count)),
      category: s(r.category, "Community"),
      activity: s(r.activity) || undefined,
      grad: GRADS[i % GRADS.length],
      type: s(r.type, "Industry"),
      blurb: s(r.blurb),
      trust: n(r.trust_score) || undefined,
      online: r.online_count != null ? kFmt(n(r.online_count)) : undefined,
      founded: s(r.founded) || undefined,
      location: s(r.location) || undefined,
      membership: MEMBERSHIP[s(r.membership)] ?? "Public",
      avatarUrl: s(r.avatar_url) || undefined,
      coverUrl: s(r.cover_url) || undefined,
      ownerId: s(r.owner_id) || undefined,
      verified: r.verified === true,
      district: s(r.district) || undefined,
      state: s(r.state) || undefined,
    };
  });
}

function mapCourses(rows: Row[]): Course[] {
  return rows.map((r, i) => {
    const price = n(r.price);
    return {
      id: s(r.id), // real Postgres uuid
      title: s(r.title),
      mentor: s(r.mentor_name) || "Mentor",
      duration: s(r.duration),
      level: s(r.level),
      price: r.is_free === true || price === 0 ? "Bonus" : rupees(price),
      learners: kFmt(n(r.learner_count)),
      grad: GRADS[i % GRADS.length],
    };
  });
}

function normalizeMode(raw: unknown): EventItem["mode"] {
  const v = s(raw).trim().toLowerCase();
  if (!v) return "In-person";
  if (v === "online" || v === "virtual" || v === "webinar" || v.includes("online")) {
    return "Online";
  }
  return "In-person";
}

function mapEvents(rows: Row[]): EventItem[] {
  // Live cloud rows only — never fill blanks from seed/mock events.
  // Keep mapping local (avoid live ↔ events circular import crashes).
  return rows.map((r) => {
    const startsRaw = r.starts_at ? s(r.starts_at) : "";
    const at = startsRaw ? new Date(startsRaw) : null;
    const valid = at && !Number.isNaN(at.getTime()) ? at : null;
    const eventTime = s(r.event_time).trim();
    const gallery = Array.isArray(r.gallery)
      ? (r.gallery as { url?: string; label?: string; kind?: string; thumb?: string }[])
          .filter((g) => g && typeof g.url === "string" && g.url)
          .map((g) => {
            const url = String(g.url);
            const kindRaw = typeof g.kind === "string" ? g.kind.toLowerCase() : "";
            const kind =
              kindRaw === "video" || kindRaw === "image"
                ? (kindRaw as "image" | "video")
                : /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(url) ||
                    /(youtube\.com|youtu\.be|vimeo\.com)\//i.test(url)
                  ? ("video" as const)
                  : ("image" as const);
            return {
              url,
              label: g.label ? String(g.label) : undefined,
              kind,
              thumb: g.thumb ? String(g.thumb) : undefined,
            };
          })
      : undefined;
    const mapPartners = (raw: unknown) =>
      Array.isArray(raw)
        ? (raw as Record<string, unknown>[])
            .filter((p) => p && typeof p.name === "string" && p.name)
            .map((p) => ({
              name: String(p.name),
              tier: p.tier ? String(p.tier) : undefined,
              blurb: p.blurb ? String(p.blurb) : undefined,
              logoUrl:
                p.logo_url || p.logoUrl
                  ? String(p.logo_url || p.logoUrl)
                  : undefined,
              website: p.website ? String(p.website) : undefined,
            }))
        : undefined;

    return {
      id: s(r.id),
      slug: s(r.slug) || s(r.id),
      day: valid ? String(valid.getDate()).padStart(2, "0") : "—",
      month: valid ? valid.toLocaleString("en-US", { month: "short" }) : "",
      title: s(r.title) || "Untitled event",
      host: s(r.host_name, "Host") || "Host",
      hostId: s(r.host_id) || undefined,
      mode: normalizeMode(r.mode),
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
      gallery,
      sponsors: mapPartners(r.sponsors),
      partners: mapPartners(r.partners),
      adminStatus:
        r.admin_status === "pending" ||
        r.admin_status === "suspended" ||
        r.admin_status === "rejected"
          ? (r.admin_status as EventItem["adminStatus"])
          : "active",
      adminNote: s(r.admin_note) || undefined,
      communityId: s(r.community_id) || undefined,
    };
  });
}

function relTime(iso: string): string {
  if (!iso) return "now";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "now";
  const mins = Math.max(0, Math.floor((Date.now() - t) / 60000));
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d`;
  return new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

const POST_KINDS = new Set(["update", "question", "requirement", "achievement", "poll"]);

function mapPosts(
  rows: Row[],
  commentMap?: Map<string, FeedPost["commentList"]>,
): FeedPost[] {
  return rows
    .filter((r) => POST_KINDS.has(s(r.kind)))
    .map((r) => {
      const a = (r.author ?? {}) as Row;
      const authorAvatar = s(a.avatar_url).trim();
      const authorHandle = s(a.handle).trim();
      const author: Person = {
        id: s(a.id) || s(r.author_id) || undefined,
        name: s(a.name, "Member"),
        role: s(a.role),
        company: s(a.company),
        city: s(a.city),
        verified: a.verified === true,
        trust: n(a.trust_score) || undefined,
        avatarUrl: authorAvatar || undefined,
        handle: authorHandle || undefined,
      };
      const mediaRows = Array.isArray(r.media)
        ? [...(r.media as Row[])].sort((x, y) => n(x.position) - n(y.position))
        : [];
      const mediaItems = mediaRows
        .filter((m) => s(m.url))
        .map((m) => {
          const kindRaw = s(m.kind, "image");
          const url = s(m.url);
          const isGif = url.toLowerCase().includes(".gif") || s(m.label).toLowerCase().includes("gif");
          return {
            id: s(m.id),
            kind: (isGif ? "gif" : kindRaw === "video" ? "video" : kindRaw === "doc" ? "doc" : "image") as
              | "image"
              | "video"
              | "gif"
              | "doc",
            url,
            label: s(m.label) || undefined,
          };
        });
      const id = s(r.id);
      const commentList = commentMap?.get(id) ?? [];
      const kind = s(r.kind) as FeedPost["kind"];
      /* Requirement posts kept their kind but lost their attachment when the
         marketplace went (0151). They render as ordinary posts now. */
      let attachment: FeedPost["attachment"] = undefined;
      if (mediaItems.length > 0) {
        attachment = {
          type: "media" as const,
          label: mediaItems[0].label || "Media",
          grad: GRADS[n(r.like_count) % GRADS.length],
          items: mediaItems,
        };
      }

      return {
        id,
        author,
        authorId: s(r.author_id) || undefined,
        time: relTime(s(r.created_at)),
        kind,
        text: s(r.text),
        likes: n(r.like_count),
        comments: Math.max(n(r.comment_count), commentList.length),
        shares: n(r.share_count),
        liked: false,
        saved: false,
        visibility: (s(r.visibility) || "public") as FeedPost["visibility"],
        commentList,
        attachment,
        editedAt: s(r.edited_at) || null,
        /* The raw timestamp, kept alongside the display string.
           `time` is already lossy ("5d ago"), which left array position as the
           only recency signal the ranker had — you cannot express "posted in
           the last 7 days" with an index. */
        createdAt: s(r.created_at) || undefined,
      };
    });
}

function mapSuggestions(
  rows: Row[],
  excludeId: string | null,
  opts?: { excludeNames?: string[]; excludeHandles?: string[] },
): Person[] {
  const nameBlock = new Set(
    (opts?.excludeNames ?? []).map((n) => n.trim().toLowerCase()).filter(Boolean),
  );
  const handleBlock = new Set(
    (opts?.excludeHandles ?? []).map((h) => h.trim().toLowerCase()).filter(Boolean),
  );

  return rows
    .filter((r) => {
      const id = s(r.id);
      if (!id) return false;
      // Never suggest the signed-in user (self-connect bug)
      if (excludeId && id === excludeId) return false;
      const name = s(r.name).trim().toLowerCase();
      if (name && nameBlock.has(name)) return false;
      const handle = s(r.handle).trim().toLowerCase();
      if (handle && handleBlock.has(handle)) return false;
      return true;
    })
    .slice(0, 12)
    .map((r) => {
      const avatar = s(r.avatar_url).trim();
      const handle = s(r.handle).trim();
      return {
        id: s(r.id) || undefined,
        name: s(r.name),
        role: s(r.role),
        company: s(r.company),
        city: s(r.city),
        verified: r.verified === true,
        trust: n(r.trust_score) || undefined,
        avatarUrl: avatar || undefined,
        handle: handle || undefined,
      };
    });
}

type StoreNotice = Notice & { read: boolean };

function mapNotices(rows: Row[]): StoreNotice[] {
  return rows.map((r) => {
    const actor = (r.actor ?? null) as Row | null;
    const actions = (Array.isArray(r.actions) ? r.actions : []).filter(
      (a): a is NonNullable<Notice["actions"]>[number] => typeof a === "string",
    );
    const actorId =
      s(r.actor_id) || (actor ? s(actor.id) : "") || undefined;
    return {
      id: s(r.id),
      type: s(r.type, "system") as Notice["type"],
      text: s(r.text),
      time: relTime(s(r.created_at)),
      actor: actor ? s(actor.name) || undefined : undefined,
      actorId: actorId || undefined,
      actorHandle: actor ? s(actor.handle) || undefined : undefined,
      actions: actions.length ? actions : undefined,
      priority: (s(r.priority) || undefined) as Notice["priority"],
      count: typeof r.count === "number" ? r.count : undefined,
      entityType: s(r.entity_type) || undefined,
      entityId: s(r.entity_id) || undefined,
      read: r.read === true,
    };
  });
}

/* ------------------------------ fetch + sync ----------------------------- */

/** Only the columns mapBusinesses + the directory visibility filter read. */
const BUSINESS_LIST_COLUMNS =
  "id, slug, owner_id, name, category, city, district, response_time, years, gst, exporter, blurb, lat, lng, logo_url, cover_url, address, hours, phone, email, website, verified, trust_score, status, published, created_at, metadata";

/** Only the columns mapCommunities + the hidden filter read (error fallback: "*"). */
const COMMUNITY_LIST_COLUMNS =
  "id, slug, name, member_count, category, activity, type, blurb, trust_score, online_count, founded, location, membership, avatar_url, cover_url, owner_id, verified, district, state, hidden, created_at";

/** Only the columns mapCourses reads (error fallback: "*"). */
const COURSE_LIST_COLUMNS =
  "id, title, mentor_name, duration, level, price, is_free, learner_count, created_at";

/**
 * Focus / tab-return / screen-mount refreshes only re-read when the store is
 * older than this. Explicit actions (pull-to-refresh, coming back online,
 * bfcache restore, realtime on the viewer's own rows) still re-read at once.
 */
export const STALE_AFTER_MS = 60_000;

/** business_members owner upsert: once per user + owned set per tab, not per hydrate. */
const ownerMembershipSynced = new Set<string>();

/** Coalesce concurrent refetchAll (auth + boot + visibility all fire at once). */
let refetchInflight: Promise<boolean> | null = null;
let lastRefetchAt = 0;

/* Cached auth user id, kept fresh by the onAuthStateChange listener below.
   We read this during refetch instead of calling sb.auth.getSession(), whose
   token-refresh network call can throw "Failed to fetch" (offline, or a browser
   extension that wraps window.fetch) and pollute the console on every poll. */
let liveUserId: string | null = null;

async function refetchAll(): Promise<boolean> {
  if (refetchInflight) return refetchInflight;
  refetchInflight = doRefetchAll().finally(() => {
    refetchInflight = null;
    lastRefetchAt = Date.now();
  });
  return refetchInflight;
}

async function doRefetchAll(): Promise<boolean> {
  const sb = supabase;
  if (!sb) return false;
  try {
    // Use the id cached by onAuthStateChange rather than sb.auth.getSession():
    // getSession() can trigger a token-refresh fetch that throws "Failed to fetch"
    // (offline, or a browser extension that wraps window.fetch). Public content
    // should still load; an unauthenticated viewer just reads as signed-out.
    const userId: string | null = liveUserId;

    /* ------------------------------------------------------------------
       Start everything that depends only on userId NOW, in parallel with
       the big content fetch below. These two used to run as later stages
       of a serial chain — saved-post ids after the content wave, the whole
       7-query user slice after the comments wave — which put two full
       round trips of pure waiting in front of every cold paint. Nothing
       about their results is needed any earlier than where they are
       awaited; only their START time moves.
    ------------------------------------------------------------------ */
    // Promise.resolve() matters: PostgREST builders are lazy and only fire on
    // .then() — a bare builder here would not start until awaited, which is
    // exactly the serialization this exists to remove.
    const savedIdsPromise = userId
      ? Promise.resolve(sb
          .from("saved_entities")
          .select("entity_id")
          .eq("user_id", userId)
          .eq("entity_type", "post")
          .order("created_at", { ascending: false })
          .limit(INITIAL_LIMITS.savedPosts))
      : null;

    const userSlicePromise = userId
      ? Promise.all([
          sb.from("community_members").select("community_id").eq("user_id", userId),
          sb.from("event_registrations").select("event_id, status").eq("user_id", userId),
          sb.from("enrollments").select("course_id").eq("user_id", userId),
          sb
            .from("connections")
            .select("requester_id, addressee_id, state")
            .eq("requester_id", userId),
          sb
            .from("connections")
            .select("requester_id, addressee_id, state")
            .eq("addressee_id", userId),
          sb.from("profiles").select("active_business_id").eq("id", userId).maybeSingle(),
          sb.from("businesses").select("*").eq("owner_id", userId).order("created_at", { ascending: true }),
        ])
      : null;

    // Fetch slices independently — one failing query must NOT wipe communities etc.
    const [
      biz,
      communitiesRaw,
      courses,
      events,
      posts,
      profiles,
      notices,
      promo,
      mobileCfg,
    ] = await Promise.all([
      /* A small newest-first sample for widgets that read the store. The
         directory and map no longer live off this slice (lib/directory-data.ts
         pages the server) — oldest-first here meant 4,900 imported listings
         never reached any screen. */
      sb.from("businesses").select(BUSINESS_LIST_COLUMNS).order("created_at", { ascending: false }).limit(INITIAL_LIMITS.businesses),
      // Prefer soft-delete filter; fall back if column/query fails
      sb
        .from("communities")
        .select(COMMUNITY_LIST_COLUMNS)
        .is("deleted_at", null)
        .order("created_at", { ascending: true })
        .limit(INITIAL_LIMITS.communities)
        .then(async (res) => {
          if (!res.error) return res;
          return sb.from("communities").select("*").order("created_at", { ascending: true }).limit(INITIAL_LIMITS.communities);
        }),
      sb
        .from("courses")
        .select(COURSE_LIST_COLUMNS)
        .order("created_at", { ascending: true })
        .limit(INITIAL_LIMITS.courses)
        .then(async (res) => {
          // Column-drift fallback: never lose the slice over a renamed column.
          if (!res.error) return res;
          return sb.from("courses").select("*").order("created_at", { ascending: true }).limit(INITIAL_LIMITS.courses);
        }),
      sb
        .from("events")
        .select("*")
        .is("deleted_at", null)
        .order("starts_at", { ascending: true })
        .limit(INITIAL_LIMITS.events)
        .then(async (res) => {
          // Fallback if soft-delete column / filter isn't available yet
          if (!res.error) return res;
          return sb
            .from("events")
            .select("*")
            .order("starts_at", { ascending: true })
            .limit(INITIAL_LIMITS.events);
        }),
      sb
        .from("posts")
        .select(
          "*, author:profiles!posts_author_id_fkey(id, handle, name, role, company, city, verified, trust_score, avatar_url), media:post_media(id, kind, url, label, position)",
        )
        .order("created_at", { ascending: false })
        .limit(INITIAL_LIMITS.posts),
      (() => {
        let q = sb
          .from("profiles")
          .select("id, handle, name, role, company, city, verified, trust_score, avatar_url")
          .order("trust_score", { ascending: false })
          .limit(INITIAL_LIMITS.profiles);
        // Drop self at the source so "People to know" never includes me
        if (userId) q = q.neq("id", userId);
        return q;
      })(),
      userId
        ? (async () => {
            // Expired (>15-day) rows are purged server-side by a nightly job;
            // the created_at cutoff below keeps them off screen until then.
            return sb
              .from("notifications")
              .select(
                "*, actor:profiles!notifications_actor_id_fkey(id, name, handle)",
              )
              .eq("user_id", userId)
              .gte("created_at", noticeCutoffIso())
              .order("created_at", { ascending: false })
              .limit(INITIAL_LIMITS.notifications);
          })()
        : Promise.resolve({ data: [] as Row[], error: null }),
      sb.from("system_settings").select("value").eq("key", "feed_promo").maybeSingle(),
      sb.from("system_settings").select("value").eq("key", "mobile_app").maybeSingle(),
    ]);

    // At least one core content table must load — otherwise schema isn't ready.
    const anyOk =
      !biz.error ||
      !communitiesRaw.error ||
      !courses.error ||
      !events.error ||
      !posts.error;
    if (!anyOk) return false;

    const communities = communitiesRaw;
    // Staff-hidden communities exist, keep members, keep auto-joining — they
    // just don't appear anywhere member-facing until shown. Filtered here so
    // every consumer of the store inherits the rule.
    if (!communities.error && communities.data) {
      communities.data = communities.data.filter((r) => (r as Row).hidden !== true);
    }

    // Bookmarked posts. The feed only loads the newest N, so a post saved a
    // while ago falls outside that page and the Saved tab looks empty. Pull the
    // user's saved posts in here, before comments/reactions/polls are attached,
    // so a saved post behaves exactly like any other loaded post.
    const savedPostIds = new Set<string>();
    if (userId && !posts.error && savedIdsPromise) {
      try {
        const { data: savedRows } = await savedIdsPromise;
        for (const r of (savedRows ?? []) as Row[]) {
          const id = s(r.entity_id);
          if (id) savedPostIds.add(id);
        }
      } catch {
        /* bookmarks optional */
      }
    }

    if (savedPostIds.size && !posts.error) {
      const loaded = new Set((posts.data ?? []).map((r) => s((r as Row).id)));
      const missing = [...savedPostIds].filter((id) => id && !loaded.has(id));
      if (missing.length) {
        try {
          const { data: extraPosts } = await sb
            .from("posts")
            .select(
              "*, author:profiles!posts_author_id_fkey(id, handle, name, role, company, city, verified, trust_score, avatar_url), media:post_media(id, kind, url, label, position)",
            )
            .in("id", missing);
          if (extraPosts?.length) {
            // Merge and re-sort so the feed stays newest-first overall.
            posts.data = [...(posts.data ?? []), ...extraPosts].sort((a, b) =>
              s((b as Row).created_at).localeCompare(s((a as Row).created_at)),
            );
          }
        } catch {
          /* bookmarks optional */
        }
      }
    }

    // Comments for the loaded posts (feed + profile)
    const postIds = !posts.error
      ? (posts.data ?? []).map((r) => s((r as Row).id)).filter(Boolean)
      : [];
    /* The second parallel wave. Comments, polls and reactions all key on the
       same post-id list and know nothing about each other — they ran one after
       another purely because the code was written top to bottom. Start all
       three here; each is awaited where its result is consumed. */
    const commentsPromise = postIds.length
      ? Promise.resolve(sb
          .from("comments")
          .select(
            "id, post_id, text, created_at, author:profiles!comments_author_id_fkey(id, handle, name, role, company, city, verified, avatar_url)",
          )
          .in("post_id", postIds)
          .order("created_at", { ascending: true })
          .limit(INITIAL_LIMITS.comments))
      : null;
    const pollsPromise = postIds.length
      ? import("../polls")
          .then((m) => m.loadPollsForPosts(postIds, userId))
          .catch(() => new Map())
      : null;
    const reactionsPromise = postIds.length
      ? import("../reactions")
          .then((m) => m.loadReactionsForPosts(postIds, userId))
          .catch(() => new Map())
      : null;

    const commentMap = new Map<string, FeedPost["commentList"]>();
    if (postIds.length && commentsPromise) {
      const { data: cRows } = await commentsPromise;
      for (const raw of cRows ?? []) {
        const c = raw as Row;
        const pid = s(c.post_id);
        const a = (c.author ?? {}) as Row;
        const list = commentMap.get(pid) ?? [];
        const commentAvatar = s(a.avatar_url).trim();
        const commentHandle = s(a.handle).trim();
        list.push({
          id: s(c.id),
          author: {
            id: s(a.id) || undefined,
            name: s(a.name, "Member"),
            role: s(a.role),
            company: s(a.company),
            city: s(a.city),
            verified: a.verified === true,
            avatarUrl: commentAvatar || undefined,
            handle: commentHandle || undefined,
          },
          text: s(c.text),
          time: relTime(s(c.created_at)),
        });
        commentMap.set(pid, list);
      }
    }

    // User-scoped memberships / connections
    let joined: Record<string, boolean> | undefined;
    let registered: Record<string, boolean> | undefined;
    let eventInterested: Record<string, boolean> | undefined;
    let enrolled: Record<string, boolean> | undefined;
    let conn: Record<string, "none" | "requested" | "incoming" | "connected"> | undefined;
    let ownBizRow: Row | null = null;

    if (userId) {
      /* Posting gate, read once per refresh so the composer can answer
         instantly instead of waiting on a round trip at the moment somebody
         clicks Create. Fire-and-forget: a slow check must never hold up the
         feed, and until it lands the composer stays open (the trigger is the
         real gate). */
      void import("../store")
        .then((m) => m.refreshPostGate())
        .catch(() => {});

      // Split connections into two eq queries — OR filters 503 under load and
      // leave conn empty → UI flashes "Not connected" after refresh.
      // (Started at the top of the function, in parallel with the content wave.)
      const [cm, er, en, cxReq, cxAdd, activeBizPref, ownBiz] = await userSlicePromise!;
      joined = Object.fromEntries((cm.data ?? []).map((r) => [s((r as Row).community_id), true]));
      registered = {};
      eventInterested = {};
      for (const raw of er.data ?? []) {
        const row = raw as Row;
        const eid = s(row.event_id);
        if (!eid) continue;
        if (s(row.status, "going") === "interested") eventInterested[eid] = true;
        else registered[eid] = true;
      }
      enrolled = Object.fromEntries((en.data ?? []).map((r) => [s((r as Row).course_id), true]));
      conn = {};
      const myId: string = userId;
      const cxRows: Row[] = [
        ...(!cxReq.error && cxReq.data ? (cxReq.data as Row[]) : []),
        ...(!cxAdd.error && cxAdd.data ? (cxAdd.data as Row[]) : []),
      ];
      const otherIds = new Set<string>();
      for (const row of cxRows) {
        const reqId: string = s(row.requester_id);
        const addId: string = s(row.addressee_id);
        const peer: string = reqId === myId ? addId : reqId;
        if (peer && peer !== myId) otherIds.add(peer);
      }
      if (otherIds.size) {
        const { data: nameRows } = await sb
          .from("profiles")
          .select("id, name")
          .in("id", [...otherIds]);
        const nameById = new Map<string, string>(
          (nameRows ?? []).map((r) => [s((r as Row).id), s((r as Row).name)]),
        );
        for (const row of cxRows) {
          const reqId: string = s(row.requester_id);
          const addId: string = s(row.addressee_id);
          const iAmRequester: boolean = reqId === myId;
          const peer: string = iAmRequester ? addId : reqId;
          if (!peer || peer === myId) continue;
          const otherName: string = nameById.get(peer) || "";
          const st: string = s(row.state);
          // Index by UUID (stable) and display name (legacy UI keys)
          const status: "connected" | "requested" | "incoming" =
            st === "connected" ? "connected" : iAmRequester ? "requested" : "incoming";
          conn[peer] = status;
          if (otherName) conn[otherName] = status;
        }
      }
      const ownedList = (ownBiz.data ?? []) as Row[];
      const activeId = s((activeBizPref.data as Row | null)?.active_business_id);
      ownBizRow =
        (activeId ? ownedList.find((r) => s(r.id) === activeId) : undefined) ??
        ownedList[0] ??
        null;
      // Best-effort: register owner memberships so Business Profiles lists them.
      // Single batched upsert — this runs on every hydrate.
      const ownerRows = ownedList
        .map((row) => s(row.id))
        .filter(Boolean)
        .map((bid) => ({ business_id: bid, user_id: userId, role: "owner", status: "active" }));
      const ownerKey = `${userId}:${ownerRows.map((r) => r.business_id).sort().join(",")}`;
      if (ownerRows.length && !ownerMembershipSynced.has(ownerKey)) {
        ownerMembershipSynced.add(ownerKey);
        void sb.from("business_members").upsert(ownerRows, { onConflict: "business_id,user_id" });
      }
    }

    if (promo.data?.value) applyRemoteFeedPromo((promo.data as Row).value);
    if (mobileCfg.data?.value) applyRemoteMobileConfig((mobileCfg.data as Row).value);

    // Apply only successful slices so a posts error cannot wipe communities.
    const patch: Record<string, unknown> = {};
    if (!biz.error) {
      // Directory: only active published businesses; owners still see their own drafts/suspended.
      const raw = (biz.data ?? []) as Row[];
      const visible = raw.filter((r) => {
        const st = s(r.status, "active");
        const published = r.published !== false;
        const isOwner = userId && s(r.owner_id) === userId;
        if (st === "deleted") return false;
        if (isOwner) return st !== "deleted";
        return st === "active" && published;
      });
      let list = mapBusinesses(visible);
      if (userId) {
        list = list.map((b) => ({ ...b, isOwn: b.ownerId === userId }));
        list.sort((a, b) => Number(!!b.isOwn) - Number(!!a.isOwn));
      }
      patch.businesses = list;
    }
    if (!communities.error) {
      const mapped = mapCommunities(communities.data ?? []);
      // Stamp membership so UI works even before joined map merges
      patch.communities = mapped.map((c) => ({
        ...c,
        joined: !!(joined && joined[c.id]),
      }));
    }
    if (!courses.error) patch.courses = mapCourses(courses.data ?? []);
    if (!events.error) patch.events = mapEvents(events.data ?? []);
    if (!posts.error) {
      let feedPosts = mapPosts(posts.data ?? [], commentMap);
      // Attach live polls (options, multi flag, my votes)
      if (postIds.length) {
        try {
          const pollMap = (await pollsPromise!) as Awaited<
            ReturnType<typeof import("../polls")["loadPollsForPosts"]>
          >;
          if (pollMap.size) {
            feedPosts = feedPosts.map((p) => {
              const poll = pollMap.get(p.id);
              if (!poll) return p;
              return {
                ...p,
                kind: "poll" as FeedPost["kind"],
                poll,
                text: p.text || poll.question,
              };
            });
            // Poll rows stored with wrong kind historically may have been filtered —
            // also surface poll-only posts if mapPosts dropped them (shouldn't now).
          }
        } catch {
          /* polls optional */
        }
        // Reactions: counts, who reacted, and current user's reaction (survives refresh)
        try {
          const reactMap = (await reactionsPromise!) as Awaited<
            ReturnType<typeof import("../reactions")["loadReactionsForPosts"]>
          >;
          if (reactMap.size) {
            feedPosts = feedPosts.map((p) => {
              const r = reactMap.get(p.id);
              if (!r) return p;
              return {
                ...p,
                likes: r.total > 0 ? r.total : p.likes,
                liked: !!r.myReaction,
                reaction: r.myReaction ?? undefined,
                reactionCounts: r.counts,
                reactors: r.reactors,
              };
            });
          }
        } catch {
          /* reactions optional */
        }

      }

      // Stamp bookmarks. mapPosts hardcodes saved:false, so without this the
      // Save button resets on every refetch.
      if (savedPostIds.size) {
        feedPosts = feedPosts.map((p) => (savedPostIds.has(p.id) ? { ...p, saved: true } : p));
      }
      patch.posts = feedPosts;
    }
    if (!profiles.error && profiles.data?.length) {
      // Self exclusion: id + name/handle from session profile when present
      let excludeNames: string[] = [];
      let excludeHandles: string[] = [];
      if (userId) {
        try {
          const { getState } = await import("../store");
          const me = getState().userProfile;
          if (me?.name) excludeNames = [me.name];
          if (me?.handle) excludeHandles = [me.handle];
          const authName = getState().authUser?.name;
          if (authName) excludeNames = [...excludeNames, authName];
        } catch {
          /* store optional */
        }
      }
      patch.suggestions = mapSuggestions(profiles.data as Row[], userId, {
        excludeNames,
        excludeHandles,
      });
    }
    // Always apply notifications for the signed-in user (including empty list)
    // so dismissed/mock rows never linger after cloud is empty.
    if (userId && !notices.error) {
      patch.notifications = mapNotices(notices.data ?? []);
    } else if (!userId) {
      patch.notifications = [];
    }
    if (joined) patch.joined = joined;
    if (registered) patch.registered = registered;
    if (eventInterested) patch.eventInterested = eventInterested;
    if (enrolled) patch.enrolled = enrolled;
    if (conn) patch.conn = conn;

    applyRemote(patch as Parameters<typeof applyRemote>[0]);
    // Own business last so directory always includes it first + lat/lng pin fields.
    if (ownBizRow) applySessionBusiness(ownBizRow);
    return true;
  } catch {
    return false;
  }
}

/**
 * On-demand refresh. Coalesces with any in-flight boot refetch.
 * @param force skip the short throttle (default: soft debounce 2.5s)
 */
export async function refetchNow(opts?: { force?: boolean }): Promise<void> {
  if (!opts?.force && Date.now() - lastRefetchAt < 2500 && !refetchInflight) {
    return;
  }
  await refetchAll();
}

/**
 * Stale-while-revalidate entry point for focus / visibility / screen mounts:
 * the store keeps rendering what it has, and a full re-read only happens when
 * the last one finished more than `maxAgeMs` ago (default 60s). Joins an
 * in-flight read instead of starting a second one.
 */
export async function refetchIfStale(maxAgeMs: number = STALE_AFTER_MS): Promise<void> {
  if (refetchInflight) {
    await refetchInflight;
    return;
  }
  if (lastRefetchAt && Date.now() - lastRefetchAt < maxAgeMs) return;
  await refetchAll();
}

/* Shared connection so React Strict Mode / HMR remounts don't open two
   "live-content" channels (reusing a subscribed channel throws when .on()
   is called again). Ref-counted cleanup tears down only on the last release. */
const LIVE_CHANNEL = "live-content";
/* Per-user channel topic prefix; the uid is appended. */
const LIVE_USER_CHANNEL = "live-user";

/*
 * Realtime is ONLY for rows scoped to the signed-in user (server-side filter),
 * so a write by one member no longer fans out a full refetch to every client.
 * Shared content (posts, comments, reactions, polls, businesses, communities,
 * courses, events) is refreshed by a jittered poll + focus/visibility instead.
 */
const USER_SCOPED_TABLES = [
  "notifications",
  "community_members",
  "event_registrations",
  "enrollments",
] as const;

/* Shared-content poll: ~90s ±20% jitter, only while the tab is visible. */
const CONTENT_POLL_MS = 90_000;
const CONTENT_POLL_JITTER = 0.2;

/* Unique suffix: a topic reused while the old channel is still leaving
   resolves to that dying instance. */
let userChannelSeq = 0;
let liveRefCount = 0;
let liveTeardown: (() => void) | null = null;
let liveConnectPromise: Promise<void> | null = null;
let messagingTeardown: (() => void) | null = null;

async function openLiveConnection(): Promise<void> {
  const sb = supabase;
  if (!sb) return;

  // Drop any leftover channel with this topic (HMR, aborted prior connect).
  for (const ch of sb.getChannels()) {
    if (ch.topic === `realtime:${LIVE_CHANNEL}` || ch.topic.endsWith(LIVE_CHANNEL)) {
      await sb.removeChannel(ch);
    }
  }

  // Drop any leftover per-user channel too.
  for (const ch of sb.getChannels()) {
    if (ch.topic.includes(`${LIVE_USER_CHANNEL}-`)) {
      await sb.removeChannel(ch);
    }
  }

  let timer: number | undefined;
  function scheduleRefetch() {
    if (typeof window === "undefined") return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void refetchAll(), 350);
  }

  /* One user-filtered channel per signed-in account; swapped on auth change. */
  let userChannel: ReturnType<typeof sb.channel> | null = null;
  let userChannelUid: string | null = null;
  let closed = false;
  function syncUserChannel(uid: string | null) {
    if (closed || uid === userChannelUid) return;
    if (userChannel) {
      void sb!.removeChannel(userChannel);
      userChannel = null;
    }
    userChannelUid = uid;
    if (!uid) return;
    // Register every listener *before* subscribe — never call .on after join.
    const ch = sb!.channel(`${LIVE_USER_CHANNEL}-${uid}-${++userChannelSeq}`);
    for (const table of USER_SCOPED_TABLES) {
      ch.on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter: `user_id=eq.${uid}` },
        scheduleRefetch,
      );
    }
    ch.on(
      "postgres_changes",
      { event: "*", schema: "public", table: "connections", filter: `requester_id=eq.${uid}` },
      scheduleRefetch,
    );
    ch.on(
      "postgres_changes",
      { event: "*", schema: "public", table: "connections", filter: `addressee_id=eq.${uid}` },
      scheduleRefetch,
    );
    ch.subscribe();
    userChannel = ch;
  }

  /* Uid whose session-scoped data (profile, own business, settings, DMs) is
     already loaded. TOKEN_REFRESHED fires roughly hourly for the same person;
     it used to re-run all of that plus a full content re-read and a fresh set
     of messaging channels. */
  let sessionLoadedFor: string | null = null;
  const { data: authSub } = sb.auth.onAuthStateChange((event, session) => {
    const u = session?.user;
    liveUserId = u?.id ?? null;
    syncUserChannel(liveUserId);
    if (u && event === "TOKEN_REFRESHED" && sessionLoadedFor === u.id) {
      void import("../device-register").then((m) => m.registerThisDevice(false)).catch(() => {});
      return;
    }
    sessionLoadedFor = u?.id ?? null;
    if (u) {
      setAuthUser({
        id: u.id,
        email: u.email ?? "",
        name: s((u.user_metadata as Row | undefined)?.name, u.email?.split("@")[0] ?? "Member"),
      });
      // Record / refresh this browser as a known device (best-effort).
      if (event === "SIGNED_IN" || event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED") {
        void import("../device-register").then((m) => m.registerThisDevice(event === "SIGNED_IN")).catch(() => {});
      }
      void sb
        .from("profiles")
        .select(
          "name, handle, role, company, city, bio, email, phone, website, available_for_work, avatar_url, cover_url, verified, trust_score, uniklife_enrolled, uniklife_journey",
        )
        .eq("id", u.id)
        .maybeSingle()
        .then(({ data }) => {
          if (data) {
            applySessionProfile({
              ...data,
              available: (data as Row).available_for_work,
            } as Row);
            /*
             * The signed-in identity follows the PLATFORM profile, not the identity
             * provider.
             *
             * authUser.name was seeded from user_metadata.name, which for a Google
             * sign-in is whatever that Google account is called. The profile is what the
             * person actually set up here. Two names then coexisted in the store and
             * components disagreed depending on which they read — the account menu showed
             * the real one while the composer greeted them by their Google name.
             *
             * Corrected here, once, so every consumer of authUser is right rather than
             * each one needing to remember to prefer the profile.
             */
            const profileName = s((data as Row).name);
            if (profileName) {
              setAuthUser({
                id: u.id,
                email: u.email ?? "",
                name: profileName,
              });
            }
          }
        });
      void sb
        .from("businesses")
        .select("*")
        .eq("owner_id", u.id)
        .limit(1)
        .maybeSingle()
        .then(({ data }) => {
          if (data) applySessionBusiness(data as Row);
        });
      // Live plan from Monetization (checkout + complimentary).
      void loadUserSubscription().then((sub) => {
        if (!sub) return;
        setPlan(sub.planKey as PlanId, sub.cycle, { quiet: true });
      });
      // User settings (language, privacy flags) from cloud — not localStorage
      void import("../user-settings").then(({ loadUserSettings }) =>
        loadUserSettings(u.id).then(async (s) => {
          setLocale(s.locale);
          setNativeLang(s.nativeLang);
          setCurrency(s.currency);
          try {
            const { setToastSoundEnabled } = await import("../toast-sound");
            setToastSoundEnabled(s.toastSound);
          } catch {
            /* optional */
          }
        }),
      );
      // Realtime DMs (WhatsApp-style)
      messagingTeardown?.();
      messagingTeardown = null;
      void hydrateMessaging().then((stop) => {
        messagingTeardown = stop;
      });
    } else {
      // Signed out / guest — never keep the previous account on screen
      clearSessionIdentity();
      messagingTeardown?.();
      messagingTeardown = null;
    }
    // INITIAL_SESSION coincides with the boot refetchAll below — don't double-fetch
    if (event !== "INITIAL_SESSION") {
      scheduleRefetch();
    }
  });

  // Seed the cached user id once so the boot refetch is personalized. This is
  // the only getSession() call in the live layer; the periodic/visibility
  // refetches read liveUserId instead, and onAuthStateChange keeps it fresh.
  try {
    const { data: sess } = await sb.auth.getSession();
    liveUserId = sess.session?.user.id ?? liveUserId;
  } catch {
    /* offline or extension-wrapped fetch — INITIAL_SESSION will set it shortly */
  }

  syncUserChannel(liveUserId);

  function stopUserChannel() {
    closed = true;
    if (userChannel) void sb!.removeChannel(userChannel);
    userChannel = null;
    userChannelUid = null;
  }

  const ok = await refetchAll();
  if (!ok) {
    authSub.subscription.unsubscribe();
    stopUserChannel();
    liveTeardown = () => {
      authSub.subscription.unsubscribe();
      stopUserChannel();
    };
    return;
  }

  // Global, low-write config only (feed promo + mobile config).
  const channel = sb.channel(LIVE_CHANNEL);
  channel.on(
    "postgres_changes",
    { event: "*", schema: "public", table: "system_settings", filter: "key=in.(feed_promo,mobile_app)" },
    scheduleRefetch,
  );
  channel.subscribe();

  // Shared content: jittered poll while visible, plus refresh on focus.
  let pollTimer: number | undefined;
  function schedulePoll() {
    const jitter = 1 - CONTENT_POLL_JITTER + Math.random() * CONTENT_POLL_JITTER * 2;
    pollTimer = window.setTimeout(() => {
      // Skip when a focus / mount / realtime read already refreshed recently.
      if (document.visibilityState === "visible") void refetchIfStale(CONTENT_POLL_MS * 0.8);
      schedulePoll();
    }, Math.round(CONTENT_POLL_MS * jitter));
  }
  schedulePoll();
  // Throttled to one full re-read per STALE_AFTER_MS: window focus fires on
  // every devtools/iframe/alt-tab switch and used to re-read everything
  // whenever 2.5s had passed.
  const onFocus = () => void refetchIfStale();
  window.addEventListener("focus", onFocus);

  liveTeardown = () => {
    window.clearTimeout(timer);
    window.clearTimeout(pollTimer);
    window.removeEventListener("focus", onFocus);
    authSub.subscription.unsubscribe();
    stopUserChannel();
    messagingTeardown?.();
    messagingTeardown = null;
    void sb.removeChannel(channel);
  };
}

/* Connect once from the hydrator: initial fetch, then realtime refetch on any
   change to the content tables. Returns a cleanup that tears the channel down
   when the last consumer releases. */
export async function connectSupabase(): Promise<() => void> {
  if (!supabase) return () => {};

  liveRefCount += 1;

  if (!liveTeardown && !liveConnectPromise) {
    liveConnectPromise = openLiveConnection()
      .catch(() => {
        /* leave teardown null; consumers still get a no-op cleanup */
      })
      .finally(() => {
        liveConnectPromise = null;
        // Strict Mode: unmount may release before open finishes — drop orphan.
        if (liveRefCount === 0 && liveTeardown) {
          const stop = liveTeardown;
          liveTeardown = null;
          stop();
        }
      });
  }

  if (liveConnectPromise) await liveConnectPromise;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    liveRefCount = Math.max(0, liveRefCount - 1);
    if (liveRefCount === 0 && liveTeardown) {
      const stop = liveTeardown;
      liveTeardown = null;
      stop();
    }
  };
}
