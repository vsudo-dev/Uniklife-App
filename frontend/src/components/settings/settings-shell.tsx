"use client";

import Link from "next/link";
import type { LucideIcon } from "@/components/ui/icons";
import { Bell, Languages, RefreshCw, Settings as SettingsIcon } from "@/components/ui/icons";
import { SettingsScreen } from "./settings-screen";
import { SETTINGS_TABS } from "./tabs";
import { SecurityScreen } from "@/components/security/security-screen";
import { NotificationPrefsScreen } from "@/components/notifications/notification-prefs-screen";
import { LanguageScreen } from "@/components/i18n/language-screen";
import { SyncScreen } from "@/components/sync/sync-screen";
import { cn } from "@/lib/utils";

/* Account surface as deep-linkable tabs — Account (profile + password +
   devices, formerly split across separate General/Security tabs), Notifications,
   Language, Sync. Billing went with the subscription model: nothing on this
   platform is sold to a member any more, so a tab describing their plan had
   nothing true to say. */
const ICONS: Record<string, LucideIcon> = {
  "": SettingsIcon,
  notifications: Bell,
  language: Languages,
  sync: RefreshCw,
};

function TabContent({ tab }: { tab: string }) {
  switch (tab) {
    case "notifications":
      return <NotificationPrefsScreen />;
    case "language":
      return <LanguageScreen />;
    case "sync":
      return <SyncScreen />;
    default:
      return (
        <div className="space-y-5">
          <SettingsScreen />
          <SecurityScreen />
        </div>
      );
  }
}

export function SettingsShell({ tab }: { tab: string }) {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <header>
        <h1 className="page-title">Settings</h1>
        <p className="page-sub">Manage your account, security and preferences.</p>
      </header>

      <div
        role="tablist"
        aria-label="Settings sections"
        className="scroll-rail -mx-1 flex gap-1.5 px-1"
      >
        {SETTINGS_TABS.map((t) => {
          const Icon = ICONS[t.slug];
          const active = t.slug === tab;
          const href = t.slug ? `/settings/${t.slug}` : "/settings";
          return (
            <Link
              key={t.slug}
              href={href}
              role="tab"
              aria-selected={active}
              className={cn("seg-tab", active ? "seg-tab-active" : "seg-tab-idle bg-card-2/80")}
            >
              <Icon className="size-3.5" strokeWidth={2} />
              {t.label}
            </Link>
          );
        })}
      </div>

      <div key={tab} className="animate-fade">
        <TabContent tab={tab} />
      </div>
    </div>
  );
}
