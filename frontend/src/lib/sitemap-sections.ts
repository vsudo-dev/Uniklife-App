/**
 * What goes in the sitemap, and how it is paged.
 *
 * The previous sitemap was a single file that asked for up to 3,000 rows per content
 * type in one query. Three problems, all of which get worse as the platform grows:
 *
 *   Truncation   A hard limit per type means everything past it is invisible to search
 *                engines forever. After importing 10,000 businesses, 8,000 of them were
 *                simply not in the file.
 *
 *   Timeouts     The sitemap runs as `anon`, which has a 3 second statement timeout. One
 *                unbounded ORDER BY over a large table exceeds it, and the section is
 *                silently dropped — a sitemap that looks fine and is missing a category.
 *
 *   Size         One file is capped by the protocol at 50,000 URLs / 50MB. There is no
 *                warning when you cross it; the tail is just ignored.
 *
 * So: an index that points at per-section files, each paged. Every page is a bounded
 * query that finishes well inside the timeout, and there is no ceiling on total URLs —
 * more content simply means more pages.
 */

/** URLs per sitemap file. Well under the 50,000 protocol limit, and a small enough
    query to finish inside anon's 3s statement timeout on a large table. */
export const PAGE_SIZE = 5000;

export type SitemapSection = {
  /** Path segment used in the file name: /sitemap/<key>-<page>.xml */
  key: string;
  table: string;
  /** Builds the public URL for a row. Returning null skips the row. */
  path: (row: SitemapRow) => string | null;
  changeFrequency: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority: number;
  /** Admin toggle in SEO settings; absent means always on. */
  toggle?: string;
  /** Extra equality filters, e.g. only active products. */
  eq?: Record<string, unknown>;
  /**
   * Whether the table soft-deletes.
   *
   * Not every table does — profiles has no deleted_at — and filtering a column that does
   * not exist fails the whole query, which would have emptied that section rather than
   * erroring loudly.
   */
  softDelete: boolean;
  /**
   * The freshest timestamp this table actually has.
   *
   * events and posts carry created_at only. Ordering by a missing updated_at fails the
   * query the same silent way.
   */
  orderBy: "updated_at" | "created_at";
  /** Columns needed to build the URL, beyond the timestamps. */
  idCols: string;
};

export type SitemapRow = {
  id?: string;
  slug?: string | null;
  handle?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
};

export const SECTIONS: SitemapSection[] = [
  {
    key: "businesses",
    table: "businesses",
    path: (r) => (r.slug ? `/business/${r.slug}` : r.id ? `/business/${r.id}` : null),
    changeFrequency: "weekly",
    priority: 0.8,
    toggle: "sitemapBusinesses",
    softDelete: true,
    orderBy: "updated_at",
    idCols: "id, slug",
  },
  {
    /*
     * Member profiles were missing entirely.
     *
     * /profile/[username] is a public, indexable page and there are as many of them as
     * there are members — after the import, more than of anything else. Leaving them out
     * meant the largest body of content on the platform was invisible to search.
     */
    key: "profiles",
    table: "profiles",
    path: (r) => (r.handle ? `/profile/${r.handle}` : null),
    changeFrequency: "weekly",
    priority: 0.6,
    toggle: "sitemapProfiles",
    softDelete: false,
    orderBy: "updated_at",
    idCols: "id, handle",
  },
  {
    key: "communities",
    table: "communities",
    path: (r) => (r.slug ? `/community/${r.slug}` : null),
    changeFrequency: "daily",
    priority: 0.75,
    toggle: "sitemapCommunities",
    softDelete: true,
    orderBy: "updated_at",
    idCols: "id, slug",
  },
  {
    key: "events",
    table: "events",
    path: (r) => (r.slug ? `/event/${r.slug}` : null),
    changeFrequency: "daily",
    priority: 0.75,
    toggle: "sitemapEvents",
    softDelete: true,
    orderBy: "created_at",
    idCols: "id, slug",
  },
  {
    key: "posts",
    table: "posts",
    path: (r) => (r.id ? `/post/${r.id}` : null),
    changeFrequency: "daily",
    priority: 0.5,
    toggle: "sitemapPosts",
    softDelete: true,
    orderBy: "created_at",
    idCols: "id",
  },
  {
    key: "courses",
    table: "courses",
    path: (r) => (r.slug ? `/course/${r.slug}` : null),
    changeFrequency: "weekly",
    priority: 0.7,
    toggle: "sitemapCourses",
    softDelete: true,
    orderBy: "updated_at",
    idCols: "id, slug",
  },
];

/** Static pages, in the index as their own file so they are never lost behind a toggle. */
export const STATIC_PATHS: { path: string; changeFrequency: SitemapSection["changeFrequency"]; priority: number }[] = [
  /* "/" is NOT listed. The platform runs on a subdomain now, so the root IS
     the feed — a signed-in surface behind AuthGate, which sends anyone
     without a session to /login, and robots.txt Disallows /login. Submitting
     it would point Search Console at a blocked destination for the most
     important URL on the host: the same contradiction avoided for /login and
     /signup below. */
  { path: "/directory", changeFrequency: "daily", priority: 0.95 },
  /* "/communities" is held back with the section (surface.communities is off
     by default since 2026-09-28): the page renders nothing and sends visitors
     home, so listing it would point crawlers at an empty redirect. Restore
     this line, and switch on "sitemapCommunities" in Admin → SEO, at launch. */
  { path: "/events", changeFrequency: "daily", priority: 0.85 },
  { path: "/learning", changeFrequency: "weekly", priority: 0.8 },
  { path: "/explore", changeFrequency: "daily", priority: 0.75 },
  /* High priority for their size: these two are what Google reads to work out
     WHO the brand is, and both are strong sitelink candidates. */
  { path: "/about", changeFrequency: "monthly", priority: 0.7 },
  { path: "/contact", changeFrequency: "monthly", priority: 0.65 },
  /* /login and /signup are NOT listed. robots.txt Disallows both, and a
     sitemap is a request to crawl — submitting a URL you have blocked is a
     direct contradiction that Search Console reports as an error, and it
     spends crawl budget arguing with itself. Sign-in is reachable from the
     homepage for humans, which is who needs it. */
  { path: "/legal", changeFrequency: "monthly", priority: 0.4 },
  { path: "/terms", changeFrequency: "monthly", priority: 0.4 },
  { path: "/privacy", changeFrequency: "monthly", priority: 0.4 },
  { path: "/refund", changeFrequency: "monthly", priority: 0.4 },
  { path: "/faq", changeFrequency: "monthly", priority: 0.4 },
  { path: "/delete-account", changeFrequency: "monthly", priority: 0.3 },
];

/** XML-escape. Slugs and handles are user-controlled, so this is not optional. */
export function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** The most recent meaningful timestamp on a row. */
export function lastmodOf(row: SitemapRow): string {
  const raw = row.updated_at || row.created_at;
  if (raw) {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return new Date().toISOString();
}
