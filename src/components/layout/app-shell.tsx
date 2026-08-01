"use client";

import { usePathname } from "next/navigation";
import { AppContent } from "@/components/layout/app-content";
import { BottomNav } from "@/components/layout/bottom-nav";
import { KeyboardShortcuts } from "@/components/layout/keyboard-shortcuts";
import { AppOverlays } from "@/components/layout/overlays";
import { PublicShareShell } from "@/components/layout/public-share-shell";
import { Sidebar } from "@/components/layout/sidebar";
import { StoreHydrator } from "@/components/layout/store-hydrator";
import { SyncStatus } from "@/components/layout/sync-status";
import { PullToRefresh } from "@/components/layout/pull-to-refresh";
import { TopBar } from "@/components/layout/topbar";
import { FreeAccessBanner } from "@/components/billing/free-access-banner";
import { ConfirmHost } from "@/components/ui/confirm-dialog";
import { Toaster } from "@/components/ui/toaster";
import { LearningPlayerProvider } from "@/components/learning/learning-player-context";
import { LearningMiniPlayer } from "@/components/learning/mini-player";
import { isPublicSharePath } from "@/lib/business-mode";

/**
 * Chooses chrome based on route:
 * - /post/[id] → public share shell (no sidebar, no admin) — like X / LinkedIn / FB
 * - everything else → full signed-in app shell
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const publicShare = isPublicSharePath(pathname);

  if (publicShare) {
    return (
      <div className="min-h-dvh bg-bg">
        <StoreHydrator />
        <PublicShareShell>{children}</PublicShareShell>
        {/* Keep toasts / confirms for react & share feedback — no create menu / messenger dock */}
        <Toaster />
        <ConfirmHost />
      </div>
    );
  }

  return (
    <LearningPlayerProvider>
      <div className="min-h-dvh min-h-[100dvh] bg-bg ub-app-root">
        <StoreHydrator />
        <KeyboardShortcuts />
        <PullToRefresh />
        <div className="mx-auto flex w-full max-w-[1480px]">
          <Sidebar />
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <TopBar />
            <SyncStatus />
            <FreeAccessBanner />
            <AppContent>{children}</AppContent>
          </div>
        </div>
        <BottomNav />
        <AppOverlays />
        {/* Course continues while browsing — local progress, no DB spam */}
        <LearningMiniPlayer />
        <Toaster />
        <ConfirmHost />
      </div>
    </LearningPlayerProvider>
  );
}
