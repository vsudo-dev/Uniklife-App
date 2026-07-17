import type { Metadata } from "next";
import { CommunityPageClient } from "@/components/communities/community-page-client";
import { getCommunityBySlug, allCommunitySlugs } from "@/lib/data";

export async function generateStaticParams() {
  return (await allCommunitySlugs()).map((slug) => ({ slug }));
}

/** Allow newly created community slugs that weren’t known at build time. */
export const dynamicParams = true;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const c = await getCommunityBySlug(slug);
  return {
    title: c?.name ?? "Community",
    description: c?.blurb,
  };
}

export default async function CommunityEntityPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const community = await getCommunityBySlug(slug);
  // Never blank the shell — client falls back to store / soft slug match.
  return <CommunityPageClient slug={slug} initial={community} />;
}
