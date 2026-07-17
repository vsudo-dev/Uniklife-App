import type { Metadata } from "next";
import { AdminSection } from "@/components/admin/sections";
import { ADMIN_ITEMS, adminItem } from "@/components/admin/nav";

export function generateStaticParams() {
  return ADMIN_ITEMS.map((i) => ({ slug: i.slug ? [i.slug] : [] }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug?: string[] }> }): Promise<Metadata> {
  const { slug } = await params;
  const key = slug?.[0] ?? "";
  return { title: `${adminItem(key).label} · Admin` };
}

export default async function AdminPage({ params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug } = await params;
  const key = slug?.[0] ?? "";
  return <AdminSection slug={key} />;
}
