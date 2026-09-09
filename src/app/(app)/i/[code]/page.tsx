import type { Metadata } from "next";
import { InviteLanding } from "@/components/growth/invite-landing";
import { fetchSeoSettings } from "@/lib/seo";
import { pageMetadataFromSeo } from "@/lib/seo-metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  const key = decodeURIComponent(code || "");
  const seo = await fetchSeoSettings();
  // Had title/description but no openGraph block, so the most-shared link in the
  // product previewed as a bare text row. noIndex stays on — an invite code is
  // not something to put in a search index — but `follow` and the OG card do not
  // depend on indexing, so the preview still renders.
  return pageMetadataFromSeo(seo, {
    title: "You're invited to Uniklife",
    description:
      "Join India's business network on a personal invite — find buyers and suppliers, list your catalogue, and grow with verified businesses.",
    path: `/i/${key}`,
    noIndex: true,
  });
}

export default async function InviteCodePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return <InviteLanding code={decodeURIComponent(code || "")} />;
}
