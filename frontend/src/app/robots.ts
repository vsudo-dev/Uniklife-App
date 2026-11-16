import type { MetadataRoute } from "next";
import { AI_BOTS, absoluteFromSeo, fetchSeoSettings, lines } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const seo = await fetchSeoSettings();
  const host = seo.siteUrl.replace(/^https?:\/\//, "");

  if (!seo.allowIndexing) {
    return {
      rules: { userAgent: "*", disallow: "/" },
      host,
    };
  }

  const disallow = lines(seo.robotsDisallow);

  const rules: MetadataRoute.Robots["rules"] = [
    {
      userAgent: "*",
      allow: "/",
      disallow: disallow.length ? disallow : undefined,
    },
  ];

  // Explicit AI bot policies
  for (const bot of AI_BOTS) {
    rules.push(
      seo.allowAiCrawlers
        ? { userAgent: bot, allow: "/", disallow }
        : { userAgent: bot, disallow: "/" },
    );
  }

  return {
    rules,
    sitemap: absoluteFromSeo(seo, "/sitemap.xml"),
    host,
  };
}
