import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RfqDetail } from "@/components/market/rfq-detail";
import { SurfaceGate } from "@/components/ui/surface-gate";
import { getMarketplaceRfqById } from "@/lib/marketplace-rfq";
import { fetchSeoSettings } from "@/lib/seo";
import { pageMetadataFromSeo } from "@/lib/seo-metadata";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

function metadataDescription(rfq: NonNullable<Awaited<ReturnType<typeof getMarketplaceRfqById>>>) {
  const description = rfq.description.trim();
  if (description) return description.slice(0, 300);
  return [
    rfq.title,
    rfq.quantity ? `Quantity: ${rfq.quantity}` : null,
    rfq.city ? `Delivery: ${rfq.city}` : null,
    rfq.budget && rfq.budget !== "—" ? `Budget: ${rfq.budget}` : null,
  ]
    .filter(Boolean)
    .join(" · ")
    .slice(0, 300);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const [rfq, seo] = await Promise.all([
    getMarketplaceRfqById(decodeURIComponent(id || "")),
    fetchSeoSettings(),
  ]);
  if (!rfq) {
    return pageMetadataFromSeo(seo, {
      title: "Requirement",
      path: `/rfq/${id}`,
      noIndex: true,
    });
  }
  return pageMetadataFromSeo(seo, {
    title: `${rfq.title} · RFQ`,
    description: metadataDescription(rfq),
    path: `/rfq/${rfq.id}`,
    type: "article",
    keywords: [rfq.title, rfq.category, rfq.city, "RFQ", "requirement", "Unikbiz"]
      .filter(Boolean)
      .join(", "),
  });
}

export default async function RfqPage({ params }: Props) {
  const { id } = await params;
  const rfq = await getMarketplaceRfqById(decodeURIComponent(id || ""));
  if (!rfq) notFound();
  return (
    <SurfaceGate surface="requirements" title="This requirement">
      <RfqDetail initialRfq={rfq} />
    </SurfaceGate>
  );
}
