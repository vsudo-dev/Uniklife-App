import type { Metadata } from "next";
import { SettingsShell } from "@/components/settings/settings-shell";
import { SETTINGS_TABS } from "@/components/settings/tabs";

export function generateStaticParams() {
  return SETTINGS_TABS.map((t) => ({ tab: t.slug ? [t.slug] : [] }));
}

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({ params }: { params: Promise<{ tab?: string[] }> }) {
  const { tab } = await params;
  const key = tab?.[0] ?? "";
  const valid = SETTINGS_TABS.some((t) => t.slug === key) ? key : "";
  return <SettingsShell tab={valid} />;
}
