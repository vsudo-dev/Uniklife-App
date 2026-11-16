import type { Metadata } from "next";
import { CommunitiesScreen } from "@/components/communities/communities-screen";
import { SurfaceGate } from "@/components/ui/surface-gate";

export const metadata: Metadata = { title: "Communities" };

export default function CommunitiesPage() {
  return (
    <SurfaceGate surface="communities" title="Communities">
      <CommunitiesScreen />
    </SurfaceGate>
  );
}
