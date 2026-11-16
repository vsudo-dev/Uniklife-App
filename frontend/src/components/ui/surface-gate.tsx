"use client";

/**
 * The door on a switched-off section.
 *
 * Hiding a section from the menus is most of the job, but a page keeps its URL:
 * bookmarks, old shares, search results and the browser's own history all lead
 * straight back into it. This wraps the screen behind the same flag the menu
 * reads, so a direct hit lands on a plain "not available" card rather than a
 * fully working page an admin believes is off.
 *
 * It is deliberately a client component rather than a `notFound()` in the route.
 * Course pages are statically generated, so a server-side check would bake
 * whatever the flag said at build time and keep saying it until the next deploy
 * — exactly the thing these switches exist to avoid.
 *
 * The page renders while the flags are still resolving, and only swaps to the
 * card once the server has positively said the section is off.
 *
 * This started out the other way — nothing until the first resolve landed, to
 * stop a hidden section flashing its content. That was wrong, and badly so:
 * `useEntitlements` begins with `loading: true`, so the whole page rendered
 * empty on the server and stayed empty until a client round trip finished.
 * Every one of these routes shipped a blank document — no content for a crawler,
 * a visible gap for anyone on a slow connection, and a permanently blank page if
 * the resolve failed. Waiting also contradicted `sectionOn`, which treats an
 * unresolved flag as ON precisely so a failed lookup cannot take the app away.
 * The flash it avoided was the smaller problem by a wide margin.
 */

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "@/components/ui/icons";
import { EmptyState } from "@/components/ui/empty-state";
import { useSurfaces, type Surfaces } from "@/lib/surfaces";

export function SurfaceGate({
  surface,
  title,
  children,
}: {
  surface: Extract<keyof Surfaces, "products" | "requirements" | "learning" | "communities">;
  /** What is unavailable, in the member's words — "Learning", "This product". */
  title: string;
  children: React.ReactNode;
}) {
  const surfaces = useSurfaces();
  const router = useRouter();
  /* Opt-in surfaces (held-back sections: Communities) read "unknown" as OFF:
     render nothing until the resolve positively enables them, and send a
     direct hit home once the section is known to be off. Shipped sections
     keep the render-while-resolving behaviour described above. */
  const optIn = surface === "communities";
  const knownOff = surfaces.ready && !surfaces[surface];
  useEffect(() => {
    if (optIn && knownOff) router.replace("/home");
  }, [optIn, knownOff, router]);

  if (optIn) return surfaces[surface] ? <>{children}</> : null;

  /* Not yet resolved counts as on — see the note above. */
  if (!surfaces.ready || surfaces[surface]) return <>{children}</>;

  return (
    <EmptyState
      icon={Lock}
      title={`${title} isn't available`}
      description="This section has been switched off. Nothing is wrong with your account — try again later."
    />
  );
}
