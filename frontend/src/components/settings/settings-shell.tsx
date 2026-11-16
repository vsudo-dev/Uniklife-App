"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { btn } from "@/components/ui/button";
import { SecurityScreen } from "@/components/security/security-screen";
import { PreferencesSection, PrivacySection, SignOutCard } from "./settings-screen";
import { SETTINGS_ANCHORS } from "./tabs";
import { readUrlParam } from "@/lib/url-state";
import { useStore } from "@/lib/store";

/* Settings is ONE page since 2026-09-29: Account → Security → Preferences →
   Privacy & data → Sign out, as grouped cards under small uppercase headings.
   It used to be four tabs (Account, Notifications, Language & region, Sync &
   offline); Sync is gone entirely. The old tab URLs still resolve — the path
   segment (or the Security screen's old ?tab=login|devices) is turned into a
   scroll to the matching anchor, and anything unknown just opens the top. */
function anchorFor(tab: string): string | null {
  const q = readUrlParam("tab");
  if (q === "devices") return "devices";
  if (q === "login") return "security";
  return SETTINGS_ANCHORS[tab] ?? null;
}

export function SettingsShell({ tab }: { tab: string }) {
  const router = useRouter();
  const authUser = useStore((s) => s.authUser);

  useEffect(() => {
    if (!authUser) return;
    const id = anchorFor(tab);
    if (!id) return;
    // Sections render after their data loads; retry briefly until the anchor exists.
    let tries = 0;
    const timer = window.setInterval(() => {
      const el = document.getElementById(id);
      if (el || ++tries > 20) {
        window.clearInterval(timer);
        el?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 150);
    return () => window.clearInterval(timer);
  }, [tab, authUser]);

  return (
    <div className="mx-auto w-full max-w-2xl min-w-0 space-y-6">
      <header>
        <h1 className="page-title">Settings</h1>
        <p className="page-sub">Manage your account, security and preferences.</p>
      </header>

      {!authUser ? (
        <div className="card space-y-3 p-6 text-center">
          <p className="text-[14px] font-bold">Sign in required</p>
          <p className="text-[12px] text-ink-3">Settings are saved to your account.</p>
          <button type="button" className={btn("primary", "md")} onClick={() => router.push("/login?next=/settings")}>
            Sign in
          </button>
        </div>
      ) : (
        <>
          <SecurityScreen />
          <PreferencesSection />
          <PrivacySection />
          <SignOutCard />
        </>
      )}
    </div>
  );
}
