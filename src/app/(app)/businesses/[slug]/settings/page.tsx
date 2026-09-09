import { BusinessSettingsClient } from "@/components/business-profiles/business-settings-client";

export const metadata = { title: "Business settings" };

export default async function BusinessSettingsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <BusinessSettingsClient slug={slug} />;
}
