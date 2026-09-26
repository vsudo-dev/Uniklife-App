import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminSection } from "@/components/admin/sections";
import {
  ADMIN_ITEMS,
  ADMIN_SECTION_REDIRECTS,
  ADMIN_SLUG_REDIRECTS,
  adminItem,
  resolveAdminRedirect,
} from "@/components/admin/nav";

export function generateStaticParams() {
  /* Both the sections that exist now and the slugs that used to, so a retired
     URL is served and redirected rather than falling through to a 404. */
  const slugs = new Set<string>([
    ...ADMIN_ITEMS.map((i) => i.slug),
    ...Object.keys(ADMIN_SLUG_REDIRECTS),
    ...Object.keys(ADMIN_SECTION_REDIRECTS),
  ]);
  return [...slugs].map((s) => ({ slug: s ? [s] : [] }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug?: string[] }> }): Promise<Metadata> {
  const { slug } = await params;
  const key = slug?.[0] ?? "";
  return { title: `${adminItem(key).label} · Admin` };
}

export default async function AdminPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const key = slug?.[0] ?? "";

  /* Sections that merged into another page keep their old URLs working — old
     slugs, old ?section= values and inner ?tab= values that moved, with every
     other parameter carried across. These are in bookmarks and in links people
     have sent each other, and a 404 for "/admin/logs" would read as the audit
     trail having been removed. See resolveAdminRedirect in components/admin/nav. */
  const moved = resolveAdminRedirect(key, await searchParams);
  if (moved) redirect(moved);

  return <AdminSection slug={key} />;
}
