/* ---------------------------------------------------------------------------
   Mock data layer — Indian-first, business-first (per the V3 spec).
   Replace with the real API layer in Phase 2.
--------------------------------------------------------------------------- */

import type { Audience } from "@/lib/uniklife";

export type Person = {
  name: string;
  role: string;
  company: string;
  city: string;
  verified?: boolean;
  trust?: number;
  mutuals?: number;
  /** Public profile photo URL (profiles.avatar_url). */
  avatarUrl?: string;
  /** profiles.id when known (stable owner key). */
  id?: string;
  /** Current public @username (profiles.handle) — never derive from display name. */
  handle?: string;
};

/**
 * Placeholder identity. Nothing imports this any more — the real signed-in user
 * comes from the session/profiles. It previously held a named person that
 * surfaced as feed and admin content.
 */
export const me: Person = { name: "", role: "", company: "", city: "" };

/**
 * Was a directory of eight invented founders used to populate the feed, the
 * Stories rail, community leadership and admin rosters. All of those now read
 * real rows, so the map is empty and kept only so the type stays exported.
 */
export const people: Record<string, Person> = {};

/* ------------------------------- Feed ----------------------------------- */

/** A single uploaded or remote media asset on a post. */
export type PostMediaItem = {
  id: string;
  kind: "image" | "video" | "gif" | "doc";
  url: string;
  label?: string;
  thumb?: string;
};

export type PostAttachment =
  | { type: "media"; label: string; grad: string; items?: PostMediaItem[] }
  | {
      type: "rfq";
      qty: string;
      budget: string;
      city: string;
      responses: number;
      /** Cloud rfqs.id when linked */
      rfqId?: string;
      category?: string;
      closes?: string;
    };

export type Post = {
  id: string;
  author: Person;
  time: string;
  kind: "update" | "question" | "requirement" | "achievement" | "poll";
  text: string;
  attachment?: PostAttachment;
  likes: number;
  comments: number;
  shares: number;
};

export const posts: Post[] = [];

export const myPosts: Post[] = [];

export const stories: Person[] = [];

/* ---------------------------- Marketplace ------------------------------- */

export type ProductIcon = "cog" | "shirt" | "box" | "leaf" | "lamp" | "zap";

export type ProductMedia = {
  id: string;
  kind: "image" | "video" | "doc" | string;
  url: string;
  label?: string;
  position?: number;
};

export type Product = {
  /**
   * Routing/display key — prefer real slug; may be uuid when slug missing.
   * Prefer `dbId` for writes; prefer `slug` for public URLs when present.
   */
  id: string;
  /**
   * Real `products.id` uuid, present only for rows loaded from Supabase.
   * Needed by anything that writes a row against the product (enquiries),
   * because `id` above may be the slug and would fail the uuid guard.
   */
  dbId?: string;
  /** Public URL slug when known */
  slug?: string;
  title: string;
  description?: string;
  price: string;
  unit: string;
  moq: string;
  seller: string;
  city: string;
  response: string;
  /** Fallback gradient when no image */
  grad: string;
  icon: ProductIcon;
  /** Real gallery URLs from product_media (images first) */
  imageUrls?: string[];
  media?: ProductMedia[];
  /** Specs from product_specs */
  specs?: { key: string; value: string }[];
  businessId?: string;
  businessSlug?: string;
  sellerVerified?: boolean;
  sellerLogoUrl?: string;
  sellerCategory?: string;
  /** Pinned on business + personal profile (max 2 per business) */
  featured?: boolean;
};

/** Empty — products load from Supabase only (demo admin toggle uses empty too). */
export const products: Product[] = [];

export type Business = {
  id: string;
  name: string;
  category: string;
  city: string;
  /** Administrative district. Set by the bulk importer and by the business
      settings form; the directory browses by it. */
  district?: string;
  response: string;
  years: number;
  gst: boolean;
  exporter?: boolean;
  blurb: string;
  lat: number;
  lng: number;
  /** Supabase row id / owner when live */
  ownerId?: string;
  slug?: string;
  logoUrl?: string;
  coverUrl?: string;
  /** Highlight “your” card in the directory */
  isOwn?: boolean;
  address?: string;
  hours?: import("./business-hours").BusinessHours;
  phone?: string;
  email?: string;
  website?: string;
  verified?: boolean;
  trustScore?: number;
  /** True when lat/lng are a city (or district) centre plus a stable jitter
      rather than a real address — `metadata.location_source = 'city_centre'`,
      set for bulk-imported businesses (0264). Show distance as approximate
      and route directions by name + city, never by these coordinates. */
  approximate?: boolean;
};

/** Empty — directory / detail pages load live Supabase businesses only. */
export const businesses: Business[] = [];

export type RfqStatus =
  | "open"
  | "closed"
  | "awarded"
  | "in_progress"
  | "completed"
  | "cancelled";

export type RfqBuyer = {
  id: string;
  name: string;
  handle?: string;
  company?: string;
  avatarUrl?: string;
  verified?: boolean;
};

export type Rfq = {
  id: string;
  title: string;
  description: string;
  category: string;
  city: string;
  budget: string;
  quotes: number;
  closes: string;
  closesAt?: string | null;
  buyer?: RfqBuyer;
  postedAt?: string;
  status: RfqStatus;
  /** Quantity / volume when known */
  quantity?: string;
  /** Linked feed post id when created from a requirement post */
  postId?: string;
};

export const rfqs: Rfq[] = [];

/* ------------------------------ Messages -------------------------------- */

export type Conversation = {
  id: string;
  person: Person;
  last: string;
  time: string;
  unread?: number;
  online?: boolean;
};

export const conversations: Conversation[] = [];

/** Optional realtime metadata on every chat bubble. */
type ChatMeta = {
  /** sending → sent → read (peer last_read_at ≥ createdAt) */
  status?: "sending" | "sent" | "delivered" | "read" | "failed";
  senderId?: string;
  createdAt?: string;
  /** Voice note (stored in body as audio_url; kind remains text for enum compat) */
  audioUrl?: string;
  durationSec?: number;
  /** Soft-deleted — show “This message was deleted” (WhatsApp / Hangouts). */
  deleted?: boolean;
  /**
   * Body is Markdown and should be rendered as such.
   *
   * Only the named agents set this (see @/lib/agent-chat). Member messages are
   * deliberately plain: someone typing `**urgent**` in a chat means to send
   * those characters, not to embolden a word.
   */
  markdown?: boolean;
  /**
   * Emoji reactions, already grouped.
   *
   * The client never holds one row per person — a room of 200 would be 200
   * objects to say "👍 12". The query groups on the way out, and `mine` is what
   * the picker needs to know whether a tap adds or removes.
   */
  reactions?: MessageReaction[];
};

/** One emoji on one message, summed across everyone who chose it. */
export type MessageReaction = {
  emoji: string;
  count: number;
  /** True when the signed-in member is one of the count. */
  mine: boolean;
};

export type ChatMessage =
  | ({
      id: string;
      from: "them" | "me";
      kind: "text";
      text: string;
      time: string;
      audioUrl?: string;
      durationSec?: number;
    } & ChatMeta)
  | ({
      id: string;
      from: "them" | "me";
      kind: "quote";
      ref: string;
      item: string;
      terms: string;
      total: string;
      lead: string;
      /** Real quotes row id — present on server-sent quotes so the buyer can
          accept straight from the chat (absent on seeded demo messages). */
      quoteId?: string;
      rfqId?: string;
      time: string;
    } & ChatMeta)
  | ({
      id: string;
      from: "them" | "me";
      kind: "invoice";
      ref: string;
      item: string;
      total: string;
      due: string;
      time: string;
    } & ChatMeta)
  | ({
      id: string;
      from: "them" | "me";
      kind: "meeting";
      title: string;
      when: string;
      mode: string;
      time: string;
    } & ChatMeta)
  | ({
      id: string;
      from: "them" | "me";
      kind: "product";
      title: string;
      price: string;
      seller: string;
      time: string;
    } & ChatMeta)
  | ({
      id: string;
      from: "them" | "me";
      kind: "card";
      name: string;
      company: string;
      role: string;
      time: string;
    } & ChatMeta)
  | ({
      id: string;
      from: "them" | "me";
      kind: "location";
      place: string;
      city: string;
      time: string;
    } & ChatMeta)
  /**
   * Real attachments, added in migration 0085.
   *
   * Chat previously had no way to carry a photo or a document at all — the
   * message_kind enum stopped at location/ai, and a voice note rode along inside a
   * text body as audio_url. Both are hosted on R2 like every other upload.
   */
  | ({
      id: string;
      from: "them" | "me";
      kind: "image";
      mediaUrl: string;
      /** Intrinsic size, so the bubble reserves its box before the image loads. */
      mediaWidth?: number;
      mediaHeight?: number;
      fileName?: string;
      text?: string;
      time: string;
    } & ChatMeta)
  | ({
      id: string;
      from: "them" | "me";
      kind: "file";
      mediaUrl: string;
      fileName: string;
      fileSize?: number;
      mimeType?: string;
      text?: string;
      time: string;
    } & ChatMeta)
  | ({ id: string; from: "them" | "me"; kind: "ai"; text: string; time: string } & ChatMeta)
  /**
   * Written by the database, not by a person — "Priya was added by the Uniklife
   * team" (migration 0173). `sender_id` is null on these rows, so it renders as
   * a centred note in the thread and never as a bubble with an author.
   */
  | ({ id: string; from: "them" | "me"; kind: "system"; text: string; time: string } & ChatMeta);

export const thread: ChatMessage[] = [];

/* ---------------------------- Notifications ----------------------------- */

export type NoticeType =
  | "connection"
  | "marketplace"
  | "business"
  | "event"
  | "community"
  | "system"
  | "security"
  | "payment"
  | "learning"
  | "ai";

export type NoticeAction =
  | "connect"
  | "decline"
  | "quote"
  | "view"
  | "reply"
  | "pay"
  | "review"
  | "chat";
export type NoticePriority = "critical" | "important";

export type Notice = {
  id: string;
  type: NoticeType;
  text: string;
  time: string;
  unread?: boolean;
  /** Display name of the actor (from joined profile). */
  actor?: string;
  /** Profile uuid of the actor — used for View / profile deep links. */
  actorId?: string;
  actorHandle?: string;
  actions?: NoticeAction[];
  priority?: NoticePriority;
  count?: number;
  /** Target entity for deep links (event, product, post, connection, …). */
  entityType?: string;
  entityId?: string;
};

/** @deprecated Empty — notifications are cloud-only (Supabase). Kept so old imports do not break. */
export const notices: Notice[] = [];

/* ------------------------------- Events --------------------------------- */

export type EventGalleryKind = "image" | "video";

export type EventGalleryItem = {
  url: string;
  label?: string;
  /** Defaults to image; inferred from the URL when missing. */
  kind?: EventGalleryKind;
  /** Optional poster frame for videos. */
  thumb?: string;
};

export type EventAdminStatus = "active" | "pending" | "suspended" | "rejected";

/** Host-managed sponsor or partner row on an event. */
export type EventOrgPartner = {
  name: string;
  tier?: string;
  blurb?: string;
  logoUrl?: string;
  website?: string;
};

export type EventItem = {
  id: string;
  /** URL slug for /event/[slug] */
  slug?: string;
  day: string;
  month: string;
  title: string;
  host: string;
  hostId?: string;
  mode: "Online" | "In-person";
  city?: string;
  attendees: string;
  /** Numeric attendee count for live updates */
  attendeeCount?: number;
  time?: string;
  timezone?: string;
  venue?: string;
  price?: string;
  capacity?: string;
  seatsLeft?: string;
  category?: string;
  about?: string;
  startsAt?: string;
  coverUrl?: string;
  logoUrl?: string;
  /** Photos and videos of what the event includes */
  gallery?: EventGalleryItem[];
  /** Host-managed sponsors */
  sponsors?: EventOrgPartner[];
  /** Host-managed partners */
  partners?: EventOrgPartner[];
  /** Staff moderation status */
  adminStatus?: EventAdminStatus;
  adminNote?: string;
  /** Set when the event was posted into a community (community-scoped event). */
  communityId?: string;
  /** Who may see it: everyone, or an explicit set of member levels. */
  audience?: Audience;
  /** False for a draft. Only the admin list reads it; members never see drafts. */
  isPublished?: boolean;
};

export const events: EventItem[] = [];

/* ------------------------------ Learning -------------------------------- */

export type Course = {
  id: string;
  title: string;
  mentor: string;
  duration: string;
  level: string;
  price: string;
  learners: string;
  grad: string;
  /** Cover image — used for the shared-link preview card. */
  coverUrl?: string;
};

export const courses: Course[] = [];

export const continueLearning: { title: string; progress: number; next: string } | null = null;

/* ----------------------------- Communities ------------------------------ */

export type Community = {
  /** Stable id (Postgres uuid when live; local seed id otherwise). Used for join/memberships. */
  id: string;
  /** URL segment for /community/[slug]. Prefer this for links. */
  slug?: string;
  name: string;
  members: string;
  category: string;
  activity?: string;
  joined?: boolean;
  grad: string;
  type?: string;
  blurb?: string;
  trust?: number;
  online?: string;
  founded?: string;
  location?: string;
  membership?: "Public" | "Approval Required" | "Invite Only" | "Paid";
  /** Community DP / logo */
  avatarUrl?: string;
  /** Banner cover */
  coverUrl?: string;
  /** Owner profile id (uuid) when live */
  ownerId?: string;
  /**
   * Official: created or endorsed by the platform, shown with a verified badge.
   * Only staff can set it — a trigger pins the column for everyone else, so this
   * value can be trusted wherever it arrives from the database.
   */
  verified?: boolean;
  /** The district this official community covers, when it is a district community. */
  district?: string;
  /** State the community belongs to, e.g. "Telangana". Set at creation. */
  state?: string;
};

export const communities: Community[] = [];

/* ------------------------------ Insights -------------------------------- */

export const trends: { tag: string; posts: string }[] = [];

export const suggestions: Person[] = [];
