import type { Metadata } from "next";
import { ProfilePageClient } from "@/components/profile/profile-page-client";
import { getPublicProfileMeta } from "@/lib/data";
import { dedupeIdentityLines } from "@/lib/identity-lines";
import { fetchSeoSettings } from "@/lib/seo";
import { pageMetadataFromSeo } from "@/lib/seo-metadata";

/** Dynamic profiles (uuid / handle / name slug) — not limited to mock people. */
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params;
  const key = decodeURIComponent(username || "");
  // Previously built from the URL string alone: the card showed the raw handle
  // with a generic "Member profile on Uniklife" line and no image. profiles is
  // publicly readable, so the card can carry the real identity.
  const [p, seo] = await Promise.all([getPublicProfileMeta(key), fetchSeoSettings()]);

  if (!p) {
    return pageMetadataFromSeo(seo, {
      title: key && key.length <= 48 ? key : "Profile",
      description: "Member profile on Uniklife",
      path: `/profile/${key}`,
      noIndex: true,
    });
  }

  // The headline is auto-composed from role + company + industry at onboarding,
  // so appending the company again printed it twice in the share card and the
  // search snippet — the two places nobody sees until it is already public.
  const sub = dedupeIdentityLines([p.headline, p.company, p.city]).join(" · ");
  return pageMetadataFromSeo(seo, {
    title: p.name,
    description: sub ? `${p.name} — ${sub}` : `${p.name} on Uniklife`,
    path: `/profile/${p.handle || key}`,
    image: p.avatarUrl,
    type: "profile",
    keywords: [p.name, p.handle, p.company, p.city, "profile", "Uniklife"]
      .filter(Boolean)
      .join(", "),
  });
}

export default async function ProfileEntityPage({ params }: Props) {
  const { username } = await params;
  return <ProfilePageClient username={username} />;
}
