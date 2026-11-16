"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { CompleteProfileDialog } from "@/components/business-profiles/complete-profile-dialog";
import { useStore } from "@/lib/store";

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
/* Create community / Host an event. Deferred like the rest: neither is on screen
   at first paint, and the event sheet pulls in the whole date-and-venue form. */
const CreateSheets = dynamic(
  () => import("@/components/create/create-sheets").then((m) => m.CreateSheets),
  { ssr: false },
);
const MediaViewer = dynamic(
  () => import("@/components/media/media-viewer").then((m) => m.MediaViewer),
  { ssr: false },
);
/**
 * True from the first time `flag` is true, forever after.
 *
 * `dynamic()` splits the chunk but the download still fires on MOUNT — and
 * these all mounted unconditionally, so every page load fetched and executed
 * eight overlay bundles (composer 1.8k lines, media viewer 1.3k, sheets 1k,
 * palette 0.6k…) to render null, racing the Supabase hydration for the
 * connection. Gating on "has ever been opened" defers each chunk to its first
 * real use, and keeping it mounted afterwards preserves close animations and
 * internal state on reopen.
 */
function useEverTrue(flag: boolean): boolean {
  const [ever, setEver] = useState(flag);
  useEffect(() => {
    if (flag) setEver(true);
  }, [flag]);
  return ever;
}

export function AppOverlays() {
  const wantPalette = useEverTrue(useStore((s) => s.paletteOpen));
  const wantCreateMenu = useEverTrue(useStore((s) => s.createMenu));
  const wantComposer = useEverTrue(useStore((s) => s.composer.open));
  const wantSheets = useEverTrue(useStore((s) => s.createSheet.kind !== null));
  const wantViewer = useEverTrue(useStore((s) => s.viewer.open));

  return (
    <>
      {/* The bottom-right floating dock is gone: it carried a "Unik AI" pill and
          a messenger launcher, two shortcuts to places the nav already goes,
          parked over the content on every page. Unik AI keeps its sidebar entry
          and /ai; conversations live in Messages and, for a community, in the
          column beside it. */}
      {wantComposer ? <ComposerModal /> : null}
      {/* Create community / Host an event open here rather than inside the
          composer — each carries rules a status box has no room for. The
          product-comparison bar that used to sit above these went with the
          marketplace in 0151. */}
      {wantSheets ? <CreateSheets /> : null}
      {wantCreateMenu ? <CreateMenu /> : null}
      {wantPalette ? <CommandPalette /> : null}
      {/* Shown when someone tries to post before their business profile is
          complete — the database blocks it either way (migration 0119). */}
      <CompleteProfileDialog />
      {wantViewer ? <MediaViewer /> : null}
    </>
  );
}
