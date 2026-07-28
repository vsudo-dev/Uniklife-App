/**
 * One page of one section: /sitemap/businesses-3.xml
 *
 * Every file is a bounded range query, so it finishes inside anon's 3 second statement
 * timeout however large the table gets. That is the difference between a sitemap that
 * quietly loses a category as the platform grows and one that keeps working.
 *
 * Each section declares the columns its table actually has. That is not defensiveness —
 * profiles has no deleted_at, and events and posts have no updated_at, so a single
 * one-size query would have filtered or ordered by a missing column and returned an
 * EMPTY file for three of the seven sections. Empty is the dangerous failure here: the
 * sitemap still validates, still returns 200, and simply tells search engines those
 * pages do not exist.
 */
import { NextResponse } from "next/server";
import { fetchSeoSettings, absoluteFromSeo } from "@/lib/seo";
import { supabase } from "@/lib/supabase/client";
import {
  PAGE_SIZE,
  SECTIONS,
  STATIC_PATHS,
  lastmodOf,
  xmlEscape,
  type SitemapRow,
} from "@/lib/sitemap-sections";

export const revalidate = 3600;

type Entry = { loc: string; lastmod: string; changefreq: string; priority: number };

function render(entries: Entry[]): string {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    entries
      .map(
        (e) =>
          `  <url>` +
          `<loc>${xmlEscape(e.loc)}</loc>` +
          `<lastmod>${e.lastmod}</lastmod>` +
          `<changefreq>${e.changefreq}</changefreq>` +
          `<priority>${e.priority.toFixed(2)}</priority>` +
          `</url>`,
      )
      .join("\n") +
    `\n</urlset>`
  );
}

const xmlResponse = (body: string, status = 200) =>
  new NextResponse(body, {
    status,
    headers: {
      "content-type": "application/xml; charset=utf-8",
      // Served from cache while it revalidates, so a crawler never waits on a rebuild.
      "cache-control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
    },
  });

export async function GET(_req: Request, ctx: { params: Promise<{ file: string }> }) {
  const seo = await fetchSeoSettings();
  if (!seo.allowIndexing) return new NextResponse("Not found", { status: 404 });

  const { file } = await ctx.params;
  // "businesses-3.xml" -> key "businesses", page 3. Supplied in the URL, so parsed
  // strictly rather than trusted.
  const match = /^([a-z-]+)-(\d+)\.xml$/.exec(file);
  if (!match) return new NextResponse("Not found", { status: 404 });
  const [, key, pageRaw] = match;
  const page = Number(pageRaw);
  if (!Number.isSafeInteger(page) || page < 0 || page > 10_000) {
    return new NextResponse("Not found", { status: 404 });
  }

  if (key === "pages") {
    return xmlResponse(
      render(
        STATIC_PATHS.map((p) => ({
          loc: absoluteFromSeo(seo, p.path),
          lastmod: new Date().toISOString(),
          changefreq: p.changeFrequency,
          priority: p.priority,
        })),
      ),
    );
  }

  const section = SECTIONS.find((s) => s.key === key);
  if (!section) return new NextResponse("Not found", { status: 404 });

  const settings = seo as unknown as Record<string, unknown>;
  if (section.toggle && settings[section.toggle] === false) {
    return new NextResponse("Not found", { status: 404 });
  }
  if (!supabase) return xmlResponse(render([]));

  // Only the columns this table has, and only the ones needed to build a URL and a
  // lastmod — a sitemap page should not drag whole records across the wire.
  let q = supabase
    .from(section.table)
    .select(`${section.idCols}, ${section.orderBy}`)
    .order(section.orderBy, { ascending: false, nullsFirst: false })
    .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
  if (section.softDelete) q = q.is("deleted_at", null);
  for (const [col, val] of Object.entries(section.eq ?? {})) q = q.eq(col, val);

  const { data, error } = await q;

  if (error) {
    /*
     * Fail loudly rather than silently.
     *
     * Returning an empty <urlset> on error tells search engines this section has no
     * pages, and they act on that. A 503 says "ask again later" and leaves the previously
     * crawled URLs alone, which is the truthful answer when we cannot read the table.
     */
    return new NextResponse(`<!-- sitemap unavailable: ${xmlEscape(error.message)} -->`, {
      status: 503,
      headers: { "content-type": "application/xml; charset=utf-8", "retry-after": "600" },
    });
  }

  return xmlResponse(
    render(
      (data ?? []).flatMap((raw) => {
        const row = raw as SitemapRow;
        const path = section.path(row);
        if (!path) return [];
        return [
          {
            loc: absoluteFromSeo(seo, path),
            lastmod: lastmodOf(row),
            changefreq: section.changeFrequency,
            priority: section.priority,
          },
        ];
      }),
    ),
  );
}
