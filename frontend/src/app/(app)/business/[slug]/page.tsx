import type { Metadata } from "next";
import { cache } from "react";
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

/* generateMetadata and the page body both need the row; React's per-request
   cache makes that one lookup (up to 3 queries) instead of two. */
const loadBusiness = cache(getBusinessBySlug);

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const key = decodeURIComponent(slug || "");
  const seo = await fetchSeoSettings();
  const b = await loadBusiness(key);
  if (!b) {
    return pageMetadataFromSeo(seo, {
      title: "Business",
      description: seo.description,
      path: `/business/${key}`,
      noIndex: true,
    });
  }
  const desc = (
    b.blurb ||
    `${b.name} — ${b.category || "Business"} in ${b.city || "India"}`
  ).slice(0, 300);
  return pageMetadataFromSeo(seo, {
    title: `${b.name}${b.city ? ` · ${b.city}` : ""}`,
    description: desc,
    path: `/business/${b.slug || key}`,
    image: b.logoUrl,
    keywords: [
      b.name,
      b.category,
      b.city,
      "GST verified",
      "business directory",
      "MSME",
      "Uniklife",
    ]
      .filter(Boolean)
      .join(", "),
  });
}

export default async function BusinessEntityPage({ params }: Props) {
  const { slug } = await params;
  const key = decodeURIComponent(slug || "");
  const seo = await fetchSeoSettings();
  const b = await loadBusiness(key);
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
      })
    : null;

  return (
    <>
      {json ? <JsonLd data={json} /> : null}
      <BusinessPageClient slug={key} />
    </>
  );
}
