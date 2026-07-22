import type { MetadataRoute } from "next";
import { absoluteFromSeo, fetchSeoSettings } from "@/lib/seo";
import { supabase } from "@/lib/supabase/client";

export const dynamic = "force-dynamic";

type Row = { slug?: string | null; id?: string; updated_at?: string | null; created_at?: string | null };

function lastmod(r: Row): Date {
  const raw = r.updated_at || r.created_at;
  if (raw) {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const seo = await fetchSeoSettings();
  if (!seo.allowIndexing) return [];

  const base = seo.siteUrl;
  const entries: MetadataRoute.Sitemap = [
    { url: absoluteFromSeo(seo, "/directory"), changeFrequency: "daily", priority: 0.95 },
    { url: absoluteFromSeo(seo, "/marketplace"), changeFrequency: "daily", priority: 0.9 },
    { url: absoluteFromSeo(seo, "/communities"), changeFrequency: "daily", priority: 0.85 },
    { url: absoluteFromSeo(seo, "/events"), changeFrequency: "daily", priority: 0.85 },
    { url: absoluteFromSeo(seo, "/learning"), changeFrequency: "weekly", priority: 0.8 },
    { url: absoluteFromSeo(seo, "/explore"), changeFrequency: "daily", priority: 0.75 },
    { url: absoluteFromSeo(seo, "/pricing"), changeFrequency: "monthly", priority: 0.7 },
    { url: absoluteFromSeo(seo, "/login"), changeFrequency: "monthly", priority: 0.4 },
    /* Public policy pages (store review + trust) */
    { url: absoluteFromSeo(seo, "/legal"), changeFrequency: "monthly", priority: 0.4 },
    { url: absoluteFromSeo(seo, "/terms"), changeFrequency: "monthly", priority: 0.4 },
    { url: absoluteFromSeo(seo, "/privacy"), changeFrequency: "monthly", priority: 0.4 },
    { url: absoluteFromSeo(seo, "/refund"), changeFrequency: "monthly", priority: 0.4 },
    { url: absoluteFromSeo(seo, "/faq"), changeFrequency: "monthly", priority: 0.4 },
    { url: absoluteFromSeo(seo, "/delete-account"), changeFrequency: "monthly", priority: 0.3 },
  ];

  if (!supabase) return entries;

  try {
    if (seo.sitemapBusinesses) {
      const { data } = await supabase
        .from("businesses")
        .select("id, slug, updated_at, created_at")
        .order("updated_at", { ascending: false })
        .limit(2000);
      for (const r of data ?? []) {
        const slug = r.slug || r.id;
        if (!slug) continue;
        entries.push({
          url: `${base}/business/${encodeURIComponent(String(slug))}`,
          lastModified: lastmod(r as Row),
          changeFrequency: "weekly",
          priority: 0.85,
        });
      }
    }

    if (seo.sitemapProducts) {
      const { data } = await supabase
        .from("products")
        .select("id, slug, updated_at, created_at")
        .order("updated_at", { ascending: false })
        .limit(3000);
      for (const r of data ?? []) {
        const slug = (r as { slug?: string }).slug || r.id;
        if (!slug) continue;
        entries.push({
          url: `${base}/product/${encodeURIComponent(String(slug))}`,
          lastModified: lastmod(r as Row),
          changeFrequency: "weekly",
          priority: 0.8,
        });
      }
    }

    if (seo.sitemapPosts) {
      const { data } = await supabase
        .from("posts")
        .select("id, created_at, updated_at, visibility")
        .eq("visibility", "public")
        .order("created_at", { ascending: false })
        .limit(2000);
      for (const r of data ?? []) {
        if (!r.id) continue;
        entries.push({
          url: `${base}/post/${encodeURIComponent(String(r.id))}`,
          lastModified: lastmod(r as Row),
          changeFrequency: "daily",
          priority: 0.7,
        });
      }
    }

    if (seo.sitemapCommunities) {
      const { data } = await supabase
        .from("communities")
        .select("id, slug, updated_at, created_at")
        .is("deleted_at", null)
        .order("updated_at", { ascending: false })
        .limit(1000);
      for (const r of data ?? []) {
        const slug = r.slug || r.id;
        if (!slug) continue;
        entries.push({
          url: `${base}/community/${encodeURIComponent(String(slug))}`,
          lastModified: lastmod(r as Row),
          changeFrequency: "weekly",
          priority: 0.75,
        });
      }
    }

    if (seo.sitemapEvents) {
      const { data } = await supabase
        .from("events")
        .select("id, slug, updated_at, created_at, starts_at")
        .order("starts_at", { ascending: false })
        .limit(1000);
      for (const r of data ?? []) {
        const slug = (r as { slug?: string }).slug || r.id;
        if (!slug) continue;
        entries.push({
          url: `${base}/event/${encodeURIComponent(String(slug))}`,
          lastModified: lastmod(r as Row),
          changeFrequency: "weekly",
          priority: 0.7,
        });
      }
    }

    if (seo.sitemapCourses) {
      const { data } = await supabase
        .from("courses")
        .select("id, slug, updated_at, created_at, status")
        .eq("status", "published")
        .order("updated_at", { ascending: false })
        .limit(1000);
      for (const r of data ?? []) {
        const slug = (r as { slug?: string }).slug || r.id;
        if (!slug) continue;
        entries.push({
          url: `${base}/course/${encodeURIComponent(String(slug))}`,
          lastModified: lastmod(r as Row),
          changeFrequency: "monthly",
          priority: 0.65,
        });
      }
    }
  } catch {
    /* return static entries */
  }

  return entries;
}
