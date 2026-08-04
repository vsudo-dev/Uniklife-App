import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductDetail } from "@/components/market/product-detail";
import { JsonLd } from "@/components/seo/json-ld";
import { SurfaceGate } from "@/components/ui/surface-gate";
import { getProductBySlug, getRelatedProducts } from "@/lib/data";
import { absoluteFromSeo, fetchSeoSettings, productJsonLd } from "@/lib/seo";
import { pageMetadataFromSeo } from "@/lib/seo-metadata";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const key = decodeURIComponent(slug || "");
  const seo = await fetchSeoSettings();
  const p = await getProductBySlug(key);
  if (!p) {
    return pageMetadataFromSeo(seo, {
      title: "Product",
      path: `/product/${key}`,
      noIndex: true,
    });
  }
  return pageMetadataFromSeo(seo, {
    title: p.title,
    description: `${p.title} by ${p.seller} · ${p.price}${p.unit || ""} · ${p.city || "India"}`.slice(0, 300),
    path: `/product/${(p as { slug?: string }).slug || key}`,
    keywords: [p.title, p.seller, p.city, "product", "marketplace", "Unikbiz"].filter(Boolean).join(", "),
  });
}

export default async function ProductEntityPage({ params }: Props) {
  const { slug } = await params;
  const key = decodeURIComponent(slug || "");
  const product = await getProductBySlug(key);
  if (!product) notFound();

  const related = await getRelatedProducts(product, 4);
  const seo = await fetchSeoSettings();
  const pathSlug = product.slug || product.dbId || key;
  const json = productJsonLd(seo, {
    name: product.title,
    description: (product.description || `${product.title} — ${product.seller}`).slice(0, 300),
    url: absoluteFromSeo(seo, `/product/${pathSlug}`),
    price: product.price,
    brand: product.seller,
    sku: product.dbId || product.id,
    image: product.imageUrls?.[0],
  });

  return (
    <SurfaceGate surface="products" title="This product">
      <JsonLd data={json} />
      <ProductDetail product={product} related={related} />
    </SurfaceGate>
  );
}
