/**
 * `/communities` — the pushed route.
 *
 * The Clubs tab no longer routes here (it renders the Business Directory —
 * see app/(tabs)/clubs.tsx), so this is now reached only by an old link, a
 * notification or a bookmark. Surface-gated the same way course/[slug].tsx
 * gates Learning: if `surface.communities` is off, bounce back rather than
 * render the hub. The screen body still lives in components/communities-hub
 * so there is one implementation, not two — nothing about it changed.
 */
import { CommunityGate } from "@/components/community-gate";
import { useEffect } from "react";
import { router } from "expo-router";
import { CommunitiesHub } from "@/components/communities-hub";
import { useSurfaces } from "@/lib/surfaces";

/* Nothing community-shaped mounts (or queries) until surface.communities is
   positively on — see components/community-gate.tsx. */
export default function CommunitiesScreenGated() {
  return (
    <CommunityGate>
      <CommunitiesScreen />
    </CommunityGate>
  );
}

function CommunitiesScreen() {
  const surfaces = useSurfaces();
  useEffect(() => {
    if (!surfaces.ready || surfaces.communities) return;
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/home" as never);
  }, [surfaces.ready, surfaces.communities]);

  return <CommunitiesHub title="Communities" />;
}
