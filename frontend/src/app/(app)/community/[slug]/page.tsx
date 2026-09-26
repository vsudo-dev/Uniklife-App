import type { Metadata } from "next";
import { CommunityPageClient } from "@/components/communities/community-page-client";
import { getCommunityBySlug, allCommunitySlugs } from "@/lib/data";
import { fetchSeoSettings } from "@/lib/seo";
import { pageMetadataFromSeo } from "@/lib/seo-metadata";
import { SurfaceGate } from "@/components/ui/surface-gate";

export async function generateStaticParams() {
  return (await allCommunitySlugs()).map((slug) => ({ slug }));
}

/** Allow newly created community slugs that weren’t known at build time. */
export const dynamicParams = true;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const [c, seo] = await Promise.all([getCommunityBySlug(slug), fetchSeoSettings()]);
  // Was `{ title, description }` only. Next.js emits no og:* tags without an
  // openGraph block, so shared community links produced no preview card at all.
  // pageMetadataFromSeo builds openGraph + twitter + canonical + image, the same
  // as /post and /business.
  if (!c) {
    return pageMetadataFromSeo(seo, {
      title: "Community",
      path: `/community/${slug}`,
      noIndex: true,
    });
  }
  return pageMetadataFromSeo(seo, {
    title: c.name,
    description:
      c.blurb ||
      `${c.name} — ${[c.category, c.location].filter(Boolean).join(" · ")} community on Uniklife`,
    path: `/community/${slug}`,
    // Banner reads better than the DP in a wide card; fall back to the DP.
    image: c.coverUrl || c.avatarUrl,
    keywords: [c.name, c.category, c.location, "community", "Uniklife"]
      .filter(Boolean)
      .join(", "),
  });
}

export default async function CommunityEntityPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const community = await getCommunityBySlug(slug);
  // Never blank the shell — client falls back to store / soft slug match.
  return (
    <SurfaceGate surface="communities" title="Communities">
      <CommunityPageClient slug={slug} initial={community} />
    </SurfaceGate>
  );
}
