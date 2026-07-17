import type { Metadata } from "next";
import { BusinessPageClient } from "@/components/business/business-page-client";
import { JsonLd } from "@/components/seo/json-ld";
import { getBusinessBySlug } from "@/lib/data";
import {
  absoluteFromSeo,
  fetchSeoSettings,
  localBusinessJsonLd,
} from "@/lib/seo";
import { pageMetadataFromSeo } from "@/lib/seo-metadata";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const key = decodeURIComponent(slug || "");
  const seo = await fetchSeoSettings();
  const b = await getBusinessBySlug(key);
  if (!b) {
    return pageMetadataFromSeo(seo, {
      title: "Business",
      description: seo.description,
      path: `/business/${key}`,
      noIndex: true,
    });
  }
  const ratingBit =
    b.rating > 0 && b.reviews > 0
      ? ` · ${b.rating.toFixed(1)}★ (${b.reviews} Unikbiz reviews)`
      : "";
  const desc = (
    b.blurb ||
    `${b.name} — ${b.category || "Business"} in ${b.city || "India"}${ratingBit}`
  ).slice(0, 300);
  return pageMetadataFromSeo(seo, {
    title:
      b.rating > 0
        ? `${b.name} · ${b.rating.toFixed(1)}★ Reviews · ${b.city || "India"}`
        : `${b.name}${b.city ? ` · ${b.city}` : ""}`,
    description: desc,
    path: `/business/${b.slug || key}`,
    image: b.logoUrl,
    keywords: [
      b.name,
      b.category,
      b.city,
      "reviews",
      "ratings",
      "GST verified",
      "business directory",
      "MSME",
      "Unikbiz",
    ]
      .filter(Boolean)
      .join(", "),
  });
}

export default async function BusinessEntityPage({ params }: Props) {
  const { slug } = await params;
  const key = decodeURIComponent(slug || "");
  const seo = await fetchSeoSettings();
  const b = await getBusinessBySlug(key);
  const json = b
    ? localBusinessJsonLd(seo, {
        name: b.name,
        description: b.blurb,
        url: absoluteFromSeo(seo, `/business/${b.slug || key}`),
        image: b.logoUrl,
        city: b.city,
        phone: b.phone,
        email: b.email,
        website: b.website,
        lat: b.lat,
        lng: b.lng,
        address: b.address,
        category: b.category,
        ratingValue: b.rating > 0 ? b.rating : undefined,
        reviewCount: b.reviews > 0 ? b.reviews : undefined,
      })
    : null;

  return (
    <>
      {json ? <JsonLd data={json} /> : null}
      <BusinessPageClient slug={key} />
    </>
  );
}
