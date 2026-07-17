import type { Metadata } from "next";
import { Suspense } from "react";
import { BusinessWorkspace } from "@/components/business-profiles/business-workspace";

export const metadata: Metadata = {
  title: "Business workspace · Unikbiz",
};

export default async function BusinessWorkspacePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return (
    <Suspense
      fallback={<div className="py-16 text-center text-sm text-ink-3">Loading workspace…</div>}
    >
      <BusinessWorkspace slug={slug} />
    </Suspense>
  );
}
