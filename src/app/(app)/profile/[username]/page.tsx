import type { Metadata } from "next";
import { ProfilePageClient } from "@/components/profile/profile-page-client";
import { getPublicProfileMeta } from "@/lib/data";
import { fetchSeoSettings } from "@/lib/seo";
import { pageMetadataFromSeo } from "@/lib/seo-metadata";

/** Dynamic profiles (uuid / handle / name slug) — not limited to mock people. */
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params;
  const key = decodeURIComponent(username || "");
  // Previously built from the URL string alone: the card showed the raw handle
  // with a generic "Member profile on Unikbiz" line and no image. profiles is
  // publicly readable, so the card can carry the real identity.
  const [p, seo] = await Promise.all([getPublicProfileMeta(key), fetchSeoSettings()]);

  if (!p) {
    return pageMetadataFromSeo(seo, {
      title: key && key.length <= 48 ? key : "Profile",
      description: "Member profile on Unikbiz",
      path: `/profile/${key}`,
      noIndex: true,
    });
  }

  const sub = [p.headline, p.company, p.city].filter(Boolean).join(" · ");
  return pageMetadataFromSeo(seo, {
    title: p.name,
    description: sub ? `${p.name} — ${sub}` : `${p.name} on Unikbiz`,
    path: `/profile/${p.handle || key}`,
    image: p.avatarUrl,
    type: "profile",
    keywords: [p.name, p.handle, p.company, p.city, "profile", "Unikbiz"]
      .filter(Boolean)
      .join(", "),
  });
}

export default async function ProfileEntityPage({ params }: Props) {
  const { username } = await params;
  return <ProfilePageClient username={username} />;
}
