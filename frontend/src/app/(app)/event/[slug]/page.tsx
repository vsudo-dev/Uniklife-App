import type { Metadata } from "next";
import { EventPageClient } from "@/components/events/event-page-client";
import { getEventBySlug, allEventSlugs } from "@/lib/data";
import { fetchSeoSettings } from "@/lib/seo";
import { pageMetadataFromSeo } from "@/lib/seo-metadata";

export async function generateStaticParams() {
  try {
    return (await allEventSlugs()).map((slug) => ({ slug }));
  } catch {
    return [];
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const [e, seo] = await Promise.all([getEventBySlug(slug), fetchSeoSettings()]);
  // See the community route: title/description alone emit no og:* tags, so
  // shared event links rendered a bare card (or none at all).
  if (!e) {
    return pageMetadataFromSeo(seo, {
      title: "Event",
      path: `/event/${slug}`,
      noIndex: true,
    });
  }
  return pageMetadataFromSeo(seo, {
    title: e.title,
    description:
      e.about ||
      `${e.title}${e.host ? ` · hosted by ${e.host}` : ""}${e.city ? ` · ${e.city}` : ""}`,
    path: `/event/${slug}`,
    image: e.coverUrl,
    type: "article",
    keywords: [e.title, e.host, e.city, "event", "Uniklife"].filter(Boolean).join(", "),
  });
}

export default async function EventEntityPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <EventPageClient slug={slug} />;
}
