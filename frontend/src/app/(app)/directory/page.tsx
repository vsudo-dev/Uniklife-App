import type { Metadata } from "next";
import { DirectoryScreen } from "@/components/directory/directory-screen";
import { pageMetadataFromSeo } from "@/lib/seo-metadata";
import { fetchSeoSettings } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const seo = await fetchSeoSettings();
  return pageMetadataFromSeo(seo, {
    title: "Business Directory",
    description:
      "Discover verified businesses across India on Uniklife — suppliers, manufacturers, exporters and partners with trust signals, locations and hours.",
    path: "/directory",
    keywords: "business directory, MSME India, suppliers, verified businesses, B2B, Uniklife",
  });
}

export default function DirectoryPage() {
  return <DirectoryScreen />;
}
