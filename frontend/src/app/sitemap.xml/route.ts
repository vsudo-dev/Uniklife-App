/**
 * The sitemap index.
 *
 * Points at one file per content type, paged. This exists instead of a single sitemap so
 * that growth is handled by adding pages rather than by silently dropping the tail —
 * the previous version capped each type and, after the 10,000-member import, most
 * businesses and every profile were missing from it.
 *
 * Counted with a head request per section rather than fetched, so building the index
 * costs one cheap COUNT per type no matter how much content exists.
 */
import { NextResponse } from "next/server";
import { fetchSeoSettings, absoluteFromSeo } from "@/lib/seo";
import { supabase } from "@/lib/supabase/client";
import { PAGE_SIZE, SECTIONS, xmlEscape } from "@/lib/sitemap-sections";

/*
 * Regenerated hourly rather than on every request.
 *
 * force-dynamic meant every crawler hit ran a full sweep of six tables. Crawlers are
 * persistent and there are many of them; that is a self-inflicted load spike on the same
 * database serving the app. An hour is well inside how fast search engines actually
 * recrawl, and new content still appears within the hour.
 */
export const revalidate = 3600;

export async function GET() {
  const seo = await fetchSeoSettings();

  // Indexing off means no sitemap at all, not an empty one — an empty sitemap is a
  // positive statement that the site has no pages.
  if (!seo.allowIndexing) {
    return new NextResponse("Not found", { status: 404 });
  }

  const files: { loc: string; lastmod: string }[] = [
    { loc: absoluteFromSeo(seo, "/sitemap/pages-0.xml"), lastmod: new Date().toISOString() },
  ];

  if (supabase) {
    for (const section of SECTIONS) {
      const settings = seo as unknown as Record<string, unknown>;
      if (section.toggle && settings[section.toggle] === false) continue;

      let q = supabase.from(section.table).select("id", { count: "exact", head: true });
      for (const [col, val] of Object.entries(section.eq ?? {})) q = q.eq(col, val);
      // Only where the column exists — profiles has no deleted_at, and filtering a
      // missing column fails the count, which would drop the section from the index.
      if (section.softDelete) q = q.is("deleted_at", null);

      const { count, error } = await q;
      // A failed count must not remove a whole section from the index — emit its first
      // page and let that file report what it can.
      const total = error ? PAGE_SIZE : (count ?? 0);
      if (total === 0) continue;

      const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      for (let page = 0; page < pages; page++) {
        files.push({
          loc: absoluteFromSeo(seo, `/sitemap/${section.key}-${page}.xml`),
          lastmod: new Date().toISOString(),
        });
      }
    }
  }

  const xml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    files
      .map((f) => `  <sitemap><loc>${xmlEscape(f.loc)}</loc><lastmod>${f.lastmod}</lastmod></sitemap>`)
      .join("\n") +
    `\n</sitemapindex>`;

  return new NextResponse(xml, {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      // Let the CDN serve it while it revalidates, so a crawler never waits on a rebuild.
      "cache-control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
