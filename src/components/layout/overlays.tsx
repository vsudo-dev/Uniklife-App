"use client";

import dynamic from "next/dynamic";
import { CompleteProfileDialog } from "@/components/business-profiles/complete-profile-dialog";

/* Heavy overlays load after first paint — keeps route clicks snappy.
   `ssr: false` is only allowed inside a Client Component, so these live here
   and get rendered from the (server) app layout. */
const CommandPalette = dynamic(
  () => import("@/components/layout/command-palette").then((m) => m.CommandPalette),
  { ssr: false },
);
const CreateMenu = dynamic(
  () => import("@/components/layout/create-menu").then((m) => m.CreateMenu),
  { ssr: false },
);
const ComposerModal = dynamic(
  () => import("@/components/feed/composer-modal").then((m) => m.ComposerModal),
  { ssr: false },
);
/* Requirement / Product / Create community. Deferred like the rest: none of them is
   on screen at first paint, and the product sheet pulls in the catalogue writer. */
const CreateSheets = dynamic(
  () => import("@/components/create/create-sheets").then((m) => m.CreateSheets),
  { ssr: false },
);
const CompareBar = dynamic(
  () => import("@/components/market/compare-bar").then((m) => m.CompareBar),
  { ssr: false },
);
const FloatingDock = dynamic(
  () => import("@/components/layout/floating-dock").then((m) => m.FloatingDock),
  { ssr: false },
);
const ForYouBubble = dynamic(
  () => import("@/components/layout/for-you-bubble").then((m) => m.ForYouBubble),
  { ssr: false },
);
const MediaViewer = dynamic(
  () => import("@/components/media/media-viewer").then((m) => m.MediaViewer),
  { ssr: false },
);
export function AppOverlays() {
  return (
    <>
      <FloatingDock />
      {/* Proactive suggestions, stacked under the Grow-my-business bubble.
          Named "For you" rather than "Ask AI" on purpose — there is already an
          Ask AI pill on the search bars doing the opposite job. */}
      <ForYouBubble />
      <CompareBar />
      <ComposerModal />
      {/* Requirement / Product / Create community open here rather than inside the
          composer — each writes to its own table and carries its own rules. */}
      <CreateSheets />
      <CreateMenu />
      <CommandPalette />
      {/* Shown when someone tries to post before their business profile is
          complete — the database blocks it either way (migration 0119). */}
      <CompleteProfileDialog />
      <MediaViewer />
    </>
  );
}
