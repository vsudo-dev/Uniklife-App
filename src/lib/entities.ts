/* ---------------------------------------------------------------------------
   Universal Entity System — everything is an Entity with one shape, one URL.
   Adapters normalise each mock type; finders resolve a slug/id to an entity.
--------------------------------------------------------------------------- */
import {
  businesses,
  communities,
  courses,
  events,
  me,
  myPosts,
  people,
  posts,
  products,
  suggestions,
  type Person,
} from "./mock";

export type EntityType =
  | "business"
  | "product"
  | "event"
  | "community"
  | "course"
  | "post"
  | "profile";

export type EntityStat = { label: string; value: string };

export type UniversalEntity = {
  type: EntityType;
  id: string;
  slug: string;
  url: string;
  title: string;
  subtitle: string;
  description: string;
  cover: string; // gradient utility classes
  avatarName: string; // seeds the avatar/thumbnail
  square?: boolean; // squircle thumbnail vs circle
  verified: boolean;
  trust?: number;
  owner: string;
  chips: string[];
  stats: EntityStat[];
};

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/** Canonical URL segment for a community (never invent from name alone when slug exists). */
export function communityPathSlug(c: { id: string; name: string; slug?: string }): string {
  if (c.slug?.trim()) return c.slug.trim();
  // Live rows sometimes used uuid as id — prefer name slug only for legacy seed ids.
  if (c.id && !/^[0-9a-f-]{36}$/i.test(c.id) && !/^cm\d+$/i.test(c.id)) return c.id;
  return slugify(c.name);
}

const DEFAULT_COVER: Record<EntityType, string> = {
  business: "from-brand/30 via-analytics/20 to-brand/10",
  product: "from-market/30 to-gold/20",
  event: "from-events/30 via-ai/20 to-events/10",
  community: "from-community/30 to-msg/20",
  course: "from-learn/30 to-ai/20",
  post: "from-brand/20 via-ai/15 to-events/20",
  profile: "from-brand/30 via-ai/20 to-events/25",
};

export function entityUrl(type: EntityType, slug: string): string {
  return `/${type}/${slug}`;
}

/* --------------------------------- adapters ------------------------------- */

function trustFromRating(rating: number): number {
  return Math.round(rating * 20);
}

export function businessEntity(b: (typeof businesses)[number]): UniversalEntity {
  const slug = slugify(b.name);
  return {
    type: "business",
    id: b.id,
    slug,
    url: entityUrl("business", slug),
    title: b.name,
    subtitle: `${b.category} · ${b.city}`,
    description: b.blurb,
    cover: DEFAULT_COVER.business,
    avatarName: b.name,
    square: true,
    verified: true,
    trust: trustFromRating(b.rating),
    owner: b.name,
    chips: [b.gst ? "GST verified" : "", b.exporter ? "Exporter" : ""].filter(Boolean),
    stats: [
      { label: "Rating", value: `${b.rating}★` },
      { label: "Reviews", value: `${b.reviews}` },
      { label: "Responds", value: b.response },
      { label: "Experience", value: `${b.years} yrs` },
    ],
  };
}

export function productEntity(p: (typeof products)[number]): UniversalEntity {
  const slug = slugify(p.title);
  return {
    type: "product",
    id: p.id,
    slug,
    url: entityUrl("product", slug),
    title: p.title,
    subtitle: `${p.seller} · ${p.city}`,
    description: `${p.title} supplied by ${p.seller}. ${p.moq}, priced at ${p.price}${p.unit}. Typical response time ${p.response}.`,
    cover: `${p.grad}`,
    avatarName: p.seller,
    square: true,
    verified: true,
    owner: p.seller,
    chips: ["Verified supplier", p.moq],
    stats: [
      { label: "Price", value: `${p.price}${p.unit}` },
      { label: "MOQ", value: p.moq.replace("MOQ ", "") },
      { label: "Rating", value: `${p.rating}★` },
      { label: "Responds", value: p.response },
    ],
  };
}

export function eventEntity(e: (typeof events)[number]): UniversalEntity {
  const slug = e.slug || slugify(e.title);
  return {
    type: "event",
    id: e.id,
    slug,
    url: entityUrl("event", slug),
    title: e.title,
    subtitle: `Hosted by ${e.host}`,
    description: `${e.title}, hosted by ${e.host}. ${e.mode === "Online" ? "Online event" : `In person in ${e.city}`}. ${e.attendees} attending.`,
    cover: DEFAULT_COVER.event,
    avatarName: e.host,
    square: true,
    verified: true,
    owner: e.host,
    chips: [e.mode === "Online" ? "Online" : (e.city ?? "In person")],
    stats: [
      { label: "Date", value: `${e.day} ${e.month}` },
      { label: "Mode", value: e.mode },
      { label: "Where", value: e.mode === "Online" ? "Online" : (e.city ?? "—") },
      { label: "Going", value: e.attendees },
    ],
  };
}

export function communityEntity(c: (typeof communities)[number]): UniversalEntity {
  const slug = communityPathSlug(c);
  return {
    type: "community",
    id: c.id,
    slug,
    url: entityUrl("community", slug),
    title: c.name,
    subtitle: `${c.category} community`,
    description: `${c.name} is a ${c.category.toLowerCase()} community with ${c.members} members. Knowledge, networking and trade — actively moderated, no spam.`,
    cover: c.grad,
    avatarName: c.name,
    square: true,
    verified: true,
    owner: c.name,
    chips: [c.category, c.activity ?? ""].filter(Boolean),
    stats: [
      { label: "Members", value: c.members },
      { label: "Category", value: c.category },
    ],
  };
}

export function courseEntity(c: (typeof courses)[number]): UniversalEntity {
  const slug = slugify(c.title);
  return {
    type: "course",
    id: c.id,
    slug,
    url: entityUrl("course", slug),
    title: c.title,
    subtitle: `by ${c.mentor}`,
    description: `${c.title} — a ${c.level.toLowerCase()} course by ${c.mentor}. ${c.duration} of practical, operator-led learning taken by ${c.learners} entrepreneurs.`,
    cover: c.grad,
    avatarName: c.mentor,
    verified: true,
    owner: c.mentor,
    chips: [c.level, c.price],
    stats: [
      { label: "Duration", value: c.duration },
      { label: "Level", value: c.level },
      { label: "Rating", value: `${c.rating}★` },
      { label: "Learners", value: c.learners },
    ],
  };
}

const allPosts = [...posts, ...myPosts];

export function postEntity(p: (typeof allPosts)[number]): UniversalEntity {
  const title = p.text.length > 64 ? `${p.text.slice(0, 61)}…` : p.text;
  return {
    type: "post",
    id: p.id,
    slug: p.id,
    url: entityUrl("post", p.id),
    title: title || `Post by ${p.author.name}`,
    subtitle: `${p.author.name} · ${p.author.company}`,
    description: p.text,
    cover: DEFAULT_COVER.post,
    avatarName: p.author.name,
    verified: !!p.author.verified,
    owner: p.author.name,
    chips: [p.kind[0].toUpperCase() + p.kind.slice(1)],
    stats: [
      { label: "Likes", value: `${p.likes}` },
      { label: "Comments", value: `${p.comments}` },
      { label: "Shares", value: `${p.shares}` },
    ],
  };
}

const allPeople: Person[] = [me, ...Object.values(people), ...suggestions];

export function profileEntity(person: Person): UniversalEntity {
  const slug = slugify(person.name);
  return {
    type: "profile",
    id: slug,
    slug,
    url: entityUrl("profile", slug),
    title: person.name,
    subtitle: `${person.role}, ${person.company}`,
    description: `${person.name} is ${person.role} at ${person.company}, based in ${person.city}.`,
    cover: DEFAULT_COVER.profile,
    avatarName: person.name,
    verified: !!person.verified,
    trust: person.trust,
    owner: person.name,
    chips: [person.city, person.company],
    stats: [
      { label: "Trust", value: person.trust ? `${person.trust}` : "—" },
      { label: "City", value: person.city },
    ],
  };
}

/* --------------------------------- finders -------------------------------- */

const byId = <T extends { id: string }>(arr: T[], key: string) => arr.find((x) => x.id === key);

export const findBusiness = (slug: string) => {
  const b = businesses.find((x) => slugify(x.name) === slug) ?? byId(businesses, slug);
  return b ? businessEntity(b) : null;
};
export const findProduct = (slug: string) => {
  const p = products.find((x) => slugify(x.title) === slug) ?? byId(products, slug);
  return p ? productEntity(p) : null;
};
export const findEvent = (slug: string) => {
  const e = events.find((x) => slugify(x.title) === slug) ?? byId(events, slug);
  return e ? eventEntity(e) : null;
};
export const findCommunity = (slug: string) => {
  const c =
    communities.find((x) => communityPathSlug(x) === slug) ??
    communities.find((x) => slugify(x.name) === slug) ??
    byId(communities, slug);
  return c ? communityEntity(c) : null;
};
export const findCourse = (slug: string) => {
  const c = courses.find((x) => slugify(x.title) === slug) ?? byId(courses, slug);
  return c ? courseEntity(c) : null;
};
export const findPost = (id: string) => {
  const p = byId(allPosts, id);
  return p ? postEntity(p) : null;
};
export const findProfile = (username: string) => {
  const person = allPeople.find((x) => slugify(x.name) === username);
  return person ? profileEntity(person) : null;
};

/* static params for prerendering the known entities */
export const businessSlugs = () => businesses.map((b) => slugify(b.name));
export const productSlugs = () => products.map((p) => slugify(p.title));
export const eventSlugs = () => events.map((e) => slugify(e.title));
export const communitySlugs = () => communities.map((c) => communityPathSlug(c));
export const courseSlugs = () => courses.map((c) => slugify(c.title));
export const postIds = () => allPosts.map((p) => p.id);
export const profileSlugs = () => allPeople.map((p) => slugify(p.name));
