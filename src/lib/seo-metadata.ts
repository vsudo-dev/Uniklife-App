import type { Metadata } from "next";
import { SITE_ORIGIN } from "@/lib/site";
import {
  absoluteFromSeo,
  fetchSeoSettings,
  type SeoSettings,
} from "@/lib/seo";

export async function buildPageMetadata(opts: {
  title: string;
  description?: string;
  path: string;
  image?: string;
  type?: "website" | "article" | "profile";
  noIndex?: boolean;
  keywords?: string;
}): Promise<Metadata> {
  const seo = await fetchSeoSettings();
  return pageMetadataFromSeo(seo, opts);
}

export function pageMetadataFromSeo(
  seo: SeoSettings,
  opts: {
    title: string;
    description?: string;
    path: string;
    image?: string;
    type?: "website" | "article" | "profile";
    noIndex?: boolean;
    keywords?: string;
  },
): Metadata {
  const title = opts.title;
  const description = opts.description || seo.description;
  const url = absoluteFromSeo(seo, opts.path);
  const image = absoluteFromSeo(seo, opts.image || seo.ogImage);
  const index = seo.allowIndexing && !opts.noIndex;

  return {
    title,
    description,
    keywords: opts.keywords || seo.keywords,
    metadataBase: new URL(seo.siteUrl || SITE_ORIGIN),
    alternates: { canonical: url },
    robots: index
      ? { index: true, follow: true, googleBot: { index: true, follow: true } }
      : { index: false, follow: false },
    openGraph: {
      type: opts.type === "article" ? "article" : "website",
      locale: seo.locale || "en_IN",
      url,
      siteName: seo.siteName,
      title,
      description,
      images: [{ url: image, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
      site: seo.twitterHandle || undefined,
      creator: seo.twitterHandle || undefined,
    },
    verification: {
      google: seo.googleSiteVerification || undefined,
      other: {
        ...(seo.bingSiteVerification
          ? { "msvalidate.01": seo.bingSiteVerification }
          : {}),
        ...(seo.yandexVerification ? { "yandex-verification": seo.yandexVerification } : {}),
      },
    },
  };
}
