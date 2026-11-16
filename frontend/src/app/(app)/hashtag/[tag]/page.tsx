import type { Metadata } from "next";
import { HashtagPageClient } from "@/components/feed/hashtag-page-client";
import { normalizeHashtag } from "@/lib/hashtags";
import { fetchSeoSettings } from "@/lib/seo";
import { pageMetadataFromSeo } from "@/lib/seo-metadata";

/* Tags are open-ended, so nothing is prebuilt; every tag renders on request,
   the same as /post/[id]. */
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ tag: string }> };

function tagFrom(raw: string) {
  let s = raw || "";
  try {
    s = decodeURIComponent(s);
  } catch {
    /* already decoded */
  }
  return normalizeHashtag(s);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { tag } = await params;
  const t = tagFrom(tag);
  const seo = await fetchSeoSettings();
  return pageMetadataFromSeo(seo, {
    title: `#${t}`,
    description: `Posts tagged #${t} on Uniklife`,
    path: `/hashtag/${encodeURIComponent(t)}`,
    noIndex: true,
  });
}

export default async function HashtagPage({ params }: Props) {
  const { tag } = await params;
  return <HashtagPageClient tag={tagFrom(tag)} />;
}
