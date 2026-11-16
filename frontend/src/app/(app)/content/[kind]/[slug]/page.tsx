import type { Metadata } from "next";
import { CmsContentPage } from "@/components/cms/content-page";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ kind: string; slug: string }>;
}): Promise<Metadata> {
  const { kind, slug } = await params;
  return {
    title: `${slug.replace(/-/g, " ")} · ${kind}`,
  };
}

export default async function ContentRoute({
  params,
}: {
  params: Promise<{ kind: string; slug: string }>;
}) {
  const { kind, slug } = await params;
  return <CmsContentPage kind={kind} slug={slug} />;
}
