import type { Metadata } from "next";
import { EventPageClient } from "@/components/events/event-page-client";
import { getEventBySlug, allEventSlugs } from "@/lib/data";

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
  const e = await getEventBySlug(slug);
  return {
    title: e?.title ?? "Event",
    description: e?.about ?? "Business event on Unikbiz",
  };
}

export default async function EventEntityPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <EventPageClient slug={slug} />;
}
