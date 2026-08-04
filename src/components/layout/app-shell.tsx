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
import dynamic from "next/dynamic";
import {
  LearningPlayerProvider,
  useLearningPlayer,
} from "@/components/learning/learning-player-context";

/**
 * The mini player drags a 1400-line media component (HLS, YouTube, Vimeo
 * wiring) behind it. Statically imported and mounted unconditionally, that
 * whole tree sat in the shared layout chunk and was parsed on /home,
 * /messages, /settings — every route — for a widget that only exists while a
 * lesson is actually playing. Dynamic + gated on the session, it costs nothing
 * until someone plays a course.
 */
const LearningMiniPlayer = dynamic(
  () => import("@/components/learning/mini-player").then((m) => m.LearningMiniPlayer),
  { ssr: false },
);

function MiniPlayerSlot() {
  const { session } = useLearningPlayer();
  if (!session) return null;
  return <LearningMiniPlayer />;
}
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
        <MiniPlayerSlot />
        <Toaster />
        <ConfirmHost />
      </div>
    </LearningPlayerProvider>
  );
}
