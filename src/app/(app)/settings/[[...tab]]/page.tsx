import type { Metadata } from "next";
import { SettingsShell } from "@/components/settings/settings-shell";
import { SETTINGS_TABS } from "@/components/settings/tabs";

export function generateStaticParams() {
  return SETTINGS_TABS.map((t) => ({ tab: t.slug ? [t.slug] : [] }));
}

export async function generateMetadata({ params }: { params: Promise<{ tab?: string[] }> }): Promise<Metadata> {
  const { tab } = await params;
  const key = tab?.[0] ?? "";
  const t = SETTINGS_TABS.find((x) => x.slug === key);
  return { title: t && key ? `${t.label} · Settings` : "Settings" };
}

export default async function SettingsPage({ params }: { params: Promise<{ tab?: string[] }> }) {
  const { tab } = await params;
  const key = tab?.[0] ?? "";
  const valid = SETTINGS_TABS.some((t) => t.slug === key) ? key : "";
  return <SettingsShell tab={valid} />;
}
