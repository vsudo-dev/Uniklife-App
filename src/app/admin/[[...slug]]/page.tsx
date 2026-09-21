import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminSection } from "@/components/admin/sections";
import { ADMIN_ITEMS, ADMIN_SLUG_REDIRECTS, adminItem } from "@/components/admin/nav";

export function generateStaticParams() {
  /* Both the sections that exist now and the slugs that used to, so a retired
     URL is served and redirected rather than falling through to a 404. */
  return [
    ...ADMIN_ITEMS.map((i) => ({ slug: i.slug ? [i.slug] : [] })),
    ...Object.keys(ADMIN_SLUG_REDIRECTS).map((s) => ({ slug: [s] })),
  ];
}

export async function generateMetadata({ params }: { params: Promise<{ slug?: string[] }> }): Promise<Metadata> {
  const { slug } = await params;
  const key = slug?.[0] ?? "";
  return { title: `${adminItem(key).label} · Admin` };
}

export default async function AdminPage({ params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug } = await params;
  const key = slug?.[0] ?? "";

  /* Sections that merged into another page keep their old URLs working. These
     are in bookmarks and in links people have sent each other, and a 404 for
     "/admin/logs" would read as the audit trail having been removed. */
  const moved = ADMIN_SLUG_REDIRECTS[key];
  if (moved) redirect(moved);

  return <AdminSection slug={key} />;
}
