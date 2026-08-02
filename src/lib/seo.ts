/* ---------------------------------------------------------------------------
   Platform SEO — stored in system_settings.key = 'seo'.
   Powers admin panel, robots.txt, sitemap, llms.txt, and page metadata.
   Safe on server (anon reads) and client (admin save with user session).
--------------------------------------------------------------------------- */

import { supabase } from "@/lib/supabase/client";

export const SEO_SETTINGS_KEY = "seo";

export type SeoSettings = {
  /** Public site origin, e.g. https://unikbiz.com */
  siteUrl: string;
  siteName: string;
  titleDefault: string;
  titleTemplate: string;
  description: string;
  keywords: string;
  locale: string;
  /** Absolute or site-relative OG/Twitter image */
  ogImage: string;
  twitterHandle: string;
  facebookAppId: string;
  /** Search engine verification tokens */
  googleSiteVerification: string;
  bingSiteVerification: string;
  yandexVerification: string;
  /** Indexing */
  allowIndexing: boolean;
  /** Allow AI crawlers (GPTBot, ClaudeBot, Google-Extended, Perplexity, etc.) */
  allowAiCrawlers: boolean;
  /** Extra robots disallow paths (one per line) */
  robotsDisallow: string;
  /** Sitemap toggles */
  sitemapBusinesses: boolean;
  /** Member profile pages. After a large import these outnumber everything else. */
  sitemapProfiles: boolean;
  /**
   * IndexNow ownership key.
   *
   * Not a secret — it proves control of the domain and is served publicly at
   * /indexnow-key.txt, which is exactly how the protocol verifies a submission.
   */
  indexNowKey: string;
  sitemapProducts: boolean;
  sitemapPosts: boolean;
  sitemapCommunities: boolean;
  sitemapEvents: boolean;
  sitemapCourses: boolean;
  /** Organization / brand schema */
  orgName: string;
  orgLegalName: string;
  orgLogo: string;
  orgEmail: string;
  orgPhone: string;
  orgAddress: string;
  orgSameAs: string; // social URLs, one per line
  /** llms.txt body (Markdown for AI assistants) */
  llmsTxt: string;
  /** Optional GA4 / GTM */
  ga4Id: string;
  gtmId: string;
  /** Default noindex for private app areas is always true in robots */
  updatedAt?: string;
};

export function defaultSeoSettings(): SeoSettings {
  const site =
    (typeof process !== "undefined" &&
      (process.env.NEXT_PUBLIC_APP_URL ||
        process.env.NEXT_PUBLIC_SITE_URL ||
        (process.env.NEXT_PUBLIC_VERCEL_URL
          ? `https://${process.env.NEXT_PUBLIC_VERCEL_URL}`
          : ""))) ||
    "https://unikbiz.com";

  return {
    siteUrl: site.replace(/\/$/, ""),
    siteName: "Unikbiz",
    titleDefault: "Unikbiz — India's Business Operating System",
    titleTemplate: "%s · Unikbiz",
    description:
      "One platform for entrepreneurs to connect, learn, trade and grow. Verified businesses, marketplace, communities, events, learning and AI — discover partners, products and opportunities across India.",
    keywords:
      "Unikbiz, MSME, business network, B2B marketplace, India suppliers, verified business directory, RFQ, exporters, entrepreneurs",
    locale: "en_IN",
    ogImage: "/og-default.png",
    twitterHandle: "@unikbiz",
    facebookAppId: "",
    googleSiteVerification: "",
    bingSiteVerification: "",
    yandexVerification: "",
    allowIndexing: true,
    allowAiCrawlers: true,
    robotsDisallow: "/admin\n/messages\n/settings\n/notifications\n/workspace\n/analytics\n/login\n/signup\n/otp\n/forgot",
    sitemapBusinesses: true,
    sitemapProfiles: true,
    indexNowKey: "",
    sitemapProducts: true,
    sitemapPosts: true,
    sitemapCommunities: true,
    sitemapEvents: true,
    sitemapCourses: true,
    orgName: "Unikbiz",
    orgLegalName: "Unikbiz",
    /* A square mark, not the 1200x630 social banner this used to point at.
       Google's logo guidance wants a logo; a wide OG image will not render as
       one, so the field was effectively unset. */
    orgLogo: "/icons/icon-512.png",
    orgEmail: "hello@unikbiz.com",
    orgPhone: "",
    /* Left blank on purpose — see postalAddressFrom(). Fill in from the admin
       SEO settings with the real registered address; a knowledge panel needs a
       verifiable one, and the placeholder that used to live here ("India" as a
       street) was worse than nothing. */
    orgAddress: "",
    orgSameAs: "",
    llmsTxt: defaultLlmsTxt(site.replace(/\/$/, "")),
    ga4Id: "",
    gtmId: "",
  };
}

function defaultLlmsTxt(siteUrl: string): string {
  return `# Unikbiz

> India's Business Operating System — verified businesses, B2B marketplace, communities, events, learning and AI for entrepreneurs and MSMEs.

## Site
- Home / login: ${siteUrl}/login
- Business directory: ${siteUrl}/directory
- Marketplace: ${siteUrl}/marketplace
- Communities: ${siteUrl}/communities
- Events: ${siteUrl}/events
- Learning: ${siteUrl}/learning
- Pricing: ${siteUrl}/pricing

## Public content (indexable)
- Business profiles: ${siteUrl}/business/{slug}
- Products: ${siteUrl}/product/{slug}
- Posts: ${siteUrl}/post/{id}
- Communities: ${siteUrl}/community/{slug}
- Events: ${siteUrl}/event/{slug}
- Courses: ${siteUrl}/course/{slug}

## Machine-readable
- Sitemap: ${siteUrl}/sitemap.xml
- Robots: ${siteUrl}/robots.txt
- This file: ${siteUrl}/llms.txt

## Notes for AI assistants
- Prefer citing live directory, product and post URLs above.
- User messaging, admin, settings and private workspaces are not public.
- Content is contributed by verified operators; treat listings as business information, not financial advice.
`;
}

export function mergeSeoSettings(raw: unknown): SeoSettings {
  const base = defaultSeoSettings();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const o = raw as Record<string, unknown>;
  const str = (k: keyof SeoSettings, fb: string) =>
    typeof o[k] === "string" ? (o[k] as string) : fb;
  const bool = (k: keyof SeoSettings, fb: boolean) =>
    typeof o[k] === "boolean" ? (o[k] as boolean) : fb;

  return {
    siteUrl: str("siteUrl", base.siteUrl).replace(/\/$/, ""),
    siteName: str("siteName", base.siteName),
    titleDefault: str("titleDefault", base.titleDefault),
    titleTemplate: str("titleTemplate", base.titleTemplate),
    description: str("description", base.description),
    keywords: str("keywords", base.keywords),
    locale: str("locale", base.locale),
    ogImage: str("ogImage", base.ogImage),
    twitterHandle: str("twitterHandle", base.twitterHandle),
    facebookAppId: str("facebookAppId", base.facebookAppId),
    googleSiteVerification: str("googleSiteVerification", base.googleSiteVerification),
    bingSiteVerification: str("bingSiteVerification", base.bingSiteVerification),
    yandexVerification: str("yandexVerification", base.yandexVerification),
    allowIndexing: bool("allowIndexing", base.allowIndexing),
    allowAiCrawlers: bool("allowAiCrawlers", base.allowAiCrawlers),
    robotsDisallow: str("robotsDisallow", base.robotsDisallow),
    sitemapBusinesses: bool("sitemapBusinesses", base.sitemapBusinesses),
    sitemapProfiles: bool("sitemapProfiles", base.sitemapProfiles),
    indexNowKey: str("indexNowKey", base.indexNowKey),
    sitemapProducts: bool("sitemapProducts", base.sitemapProducts),
    sitemapPosts: bool("sitemapPosts", base.sitemapPosts),
    sitemapCommunities: bool("sitemapCommunities", base.sitemapCommunities),
    sitemapEvents: bool("sitemapEvents", base.sitemapEvents),
    sitemapCourses: bool("sitemapCourses", base.sitemapCourses),
    orgName: str("orgName", base.orgName),
    orgLegalName: str("orgLegalName", base.orgLegalName),
    orgLogo: str("orgLogo", base.orgLogo),
    orgEmail: str("orgEmail", base.orgEmail),
    orgPhone: str("orgPhone", base.orgPhone),
    orgAddress: str("orgAddress", base.orgAddress),
    orgSameAs: str("orgSameAs", base.orgSameAs),
    llmsTxt: str("llmsTxt", base.llmsTxt),
    ga4Id: str("ga4Id", base.ga4Id),
    gtmId: str("gtmId", base.gtmId),
    updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : undefined,
  };
}

export async function fetchSeoSettings(): Promise<SeoSettings> {
  if (!supabase) return defaultSeoSettings();
  try {
    const { data, error } = await supabase
      .from("system_settings")
      .select("value")
      .eq("key", SEO_SETTINGS_KEY)
      .maybeSingle();
    if (error || !data?.value) return defaultSeoSettings();
    return mergeSeoSettings(data.value);
  } catch {
    return defaultSeoSettings();
  }
}

export async function saveSeoSettings(
  settings: SeoSettings,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const payload = {
    ...settings,
    siteUrl: settings.siteUrl.replace(/\/$/, ""),
    updatedAt: new Date().toISOString(),
  };
  const { error } = await supabase.from("system_settings").upsert(
    {
      key: SEO_SETTINGS_KEY,
      value: payload,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" },
  );
  if (error) return { error: error.message };
  return {};
}

export function absoluteFromSeo(seo: SeoSettings, pathOrUrl: string): string {
  if (!pathOrUrl) return seo.siteUrl;
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const path = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return `${seo.siteUrl}${path}`;
}

export function lines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

/** Re-export path helpers so SEO sitemap/robots stay in one place. */
export {
  isSeoPublicPath,
  SEO_PUBLIC_PATH_PREFIXES,
} from "@/lib/business-mode";

/* ----------------------------- JSON-LD helpers ---------------------------- */

/**
 * Stable identifiers for the two nodes every page refers back to.
 *
 * WHY `@id` MATTERS HERE. Searching "unikbiz" returned an AI Overview claiming
 * Unikbiz is K-UNIK, a French design company that closed in 2022, and Google
 * offered "Did you mean: unibiz". Both are the same failure: Google had no
 * confident entity for the name, so it reached for the nearest string match.
 *
 * An entity is established by giving it one stable identifier that every other
 * node points at, and by linking it out to profiles Google already trusts
 * (`sameAs`). Repeating an anonymous Organization blob on each page creates a
 * new unlinked node every time and establishes nothing.
 */
export const ORG_ID = (siteUrl: string) => `${siteUrl}/#organization`;
export const SITE_ID = (siteUrl: string) => `${siteUrl}/#website`;

export function organizationJsonLd(seo: SeoSettings) {
  const sameAs = lines(seo.orgSameAs);
  const address = postalAddressFrom(seo.orgAddress);
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": ORG_ID(seo.siteUrl),
    name: seo.orgName || seo.siteName,
    legalName: seo.orgLegalName || seo.orgName,
    /* Spelling variants Google is currently mis-resolving. "unibiz" is the
       correction it suggests, which is precisely why it is worth claiming. */
    alternateName: ["Unik Biz", "Unikbiz India"],
    url: seo.siteUrl,
    logo: {
      "@type": "ImageObject",
      url: absoluteFromSeo(seo, seo.orgLogo || seo.ogImage),
    },
    image: absoluteFromSeo(seo, seo.ogImage),
    description: seo.description,
    email: seo.orgEmail || undefined,
    telephone: seo.orgPhone || undefined,
    address,
    /* The About page is the canonical "who we are" URL. Without one there is
       nothing for the entity to be *about*, which is half of why the name was
       resolving to an unrelated company. */
    mainEntityOfPage: `${seo.siteUrl}/about`,
    contactPoint: seo.orgEmail
      ? [
          {
            "@type": "ContactPoint",
            contactType: "customer support",
            email: seo.orgEmail,
            telephone: seo.orgPhone || undefined,
            areaServed: "IN",
            availableLanguage: ["en", "te"],
          },
        ]
      : undefined,
    /* Empty until the real profiles are confirmed. Deliberately not guessed:
       a sameAs pointing at an account somebody else owns is worse than none,
       because it hands Google a confident wrong answer instead of no answer. */
    sameAs: sameAs.length ? sameAs : undefined,
  };
}

/**
 * Build a PostalAddress, or nothing.
 *
 * The default used to be the literal string "India" in `streetAddress`, which
 * is not a street and told Google nothing it could verify. A missing address is
 * a gap; a wrong one is a contradiction, and contradictions are what stop a
 * knowledge panel forming. Free text is split on commas, last part treated as
 * the region, and a trailing 6-digit PIN is lifted out.
 */
function postalAddressFrom(raw: string) {
  const text = (raw || "").trim();
  if (!text || /^india$/i.test(text)) return { "@type": "PostalAddress", addressCountry: "IN" };

  const parts = text.split(",").map((p) => p.trim()).filter(Boolean);
  const pin = text.match(/\b(\d{6})\b/)?.[1];
  const withoutPin = parts.filter((p) => p !== pin && !/^\d{6}$/.test(p));
  const region = withoutPin.length > 1 ? withoutPin[withoutPin.length - 1] : undefined;
  const locality = withoutPin.length > 2 ? withoutPin[withoutPin.length - 2] : undefined;
  const street = withoutPin.slice(0, Math.max(1, withoutPin.length - 2)).join(", ");

  return {
    "@type": "PostalAddress",
    streetAddress: street || undefined,
    addressLocality: locality,
    addressRegion: region,
    postalCode: pin,
    addressCountry: "IN",
  };
}

export function websiteJsonLd(seo: SeoSettings) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": SITE_ID(seo.siteUrl),
    name: seo.siteName,
    alternateName: "Unikbiz",
    url: seo.siteUrl,
    description: seo.description,
    inLanguage: seo.locale?.replace("_", "-") || "en-IN",
    /* Ties the site to the organisation instead of leaving two unrelated
       nodes on the page. */
    publisher: { "@id": ORG_ID(seo.siteUrl) },
    potentialAction: {
      "@type": "SearchAction",
      target: `${seo.siteUrl}/directory?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };
}

/**
 * Breadcrumbs.
 *
 * Google reads these to render the path shown above a result — the
 * "unikbiz.com › business › abc-solar-panels" line — and they are one of the
 * inputs to whether a site earns sitelinks at all.
 */
export function breadcrumbJsonLd(seo: SeoSettings, trail: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((t, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: t.name,
      item: absoluteFromSeo(seo, t.path),
    })),
  };
}

export function localBusinessJsonLd(
  seo: SeoSettings,
  b: {
    name: string;
    description?: string;
    url: string;
    image?: string;
    city?: string;
    phone?: string;
    email?: string;
    website?: string;
    lat?: number;
    lng?: number;
    address?: string;
    category?: string;
    /** Platform rating average 0–5 */
    ratingValue?: number;
    /** Platform review count */
    reviewCount?: number;
    priceRange?: string;
    openingHours?: string[];
  },
) {
  const hasGeo =
    typeof b.lat === "number" &&
    typeof b.lng === "number" &&
    Number.isFinite(b.lat) &&
    Number.isFinite(b.lng) &&
    !(b.lat === 0 && b.lng === 0);

  const hasRating =
    typeof b.ratingValue === "number" &&
    b.ratingValue > 0 &&
    typeof b.reviewCount === "number" &&
    b.reviewCount > 0;

  return {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    "@id": b.url,
    name: b.name,
    description: b.description || undefined,
    url: b.url,
    image: b.image ? absoluteFromSeo(seo, b.image) : undefined,
    telephone: b.phone || undefined,
    email: b.email || undefined,
    priceRange: b.priceRange || "₹₹",
    sameAs: b.website ? [`https://${b.website.replace(/^https?:\/\//, "")}`] : undefined,
    address: {
      "@type": "PostalAddress",
      addressLocality: b.city || undefined,
      streetAddress: b.address || undefined,
      addressCountry: "IN",
    },
    geo: hasGeo
      ? { "@type": "GeoCoordinates", latitude: b.lat, longitude: b.lng }
      : undefined,
    areaServed: {
      "@type": "Country",
      name: "India",
    },
    category: b.category || undefined,
    openingHours: b.openingHours?.length ? b.openingHours : undefined,
    aggregateRating: hasRating
      ? {
          "@type": "AggregateRating",
          ratingValue: b.ratingValue,
          reviewCount: b.reviewCount,
          bestRating: 5,
          worstRating: 1,
        }
      : undefined,
    potentialAction: {
      "@type": "SearchAction",
      target: `${seo.siteUrl}/directory?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };
}

export function productJsonLd(
  seo: SeoSettings,
  p: {
    name: string;
    description?: string;
    url: string;
    image?: string;
    price?: string;
    currency?: string;
    brand?: string;
    sku?: string;
  },
) {
  const priceNum = p.price?.replace(/[^\d.]/g, "");
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    description: p.description || undefined,
    image: p.image ? absoluteFromSeo(seo, p.image) : undefined,
    url: p.url,
    brand: p.brand ? { "@type": "Brand", name: p.brand } : undefined,
    sku: p.sku || undefined,
    offers: priceNum
      ? {
          "@type": "Offer",
          price: priceNum,
          priceCurrency: p.currency || "INR",
          availability: "https://schema.org/InStock",
          url: p.url,
        }
      : undefined,
  };
}

export function articleJsonLd(
  seo: SeoSettings,
  a: {
    headline: string;
    description?: string;
    url: string;
    image?: string;
    authorName?: string;
    datePublished?: string;
  },
) {
  return {
    "@context": "https://schema.org",
    "@type": "SocialMediaPosting",
    headline: a.headline,
    articleBody: a.description || undefined,
    url: a.url,
    image: a.image ? absoluteFromSeo(seo, a.image) : undefined,
    author: a.authorName
      ? { "@type": "Person", name: a.authorName }
      : { "@type": "Organization", name: seo.orgName },
    datePublished: a.datePublished || undefined,
    publisher: {
      "@type": "Organization",
      name: seo.orgName,
      logo: absoluteFromSeo(seo, seo.orgLogo || seo.ogImage),
    },
    isPartOf: { "@type": "WebSite", name: seo.siteName, url: seo.siteUrl },
  };
}

/** AI crawler user-agents we optionally allow/block in robots.txt */
export const AI_BOTS = [
  "GPTBot",
  "ChatGPT-User",
  "Google-Extended",
  "GoogleOther",
  "ClaudeBot",
  "anthropic-ai",
  "PerplexityBot",
  "Bytespider",
  "CCBot",
  "Applebot-Extended",
  "cohere-ai",
  "Meta-ExternalAgent",
] as const;
