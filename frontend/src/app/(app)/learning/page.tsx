import type { Metadata } from "next";
import { LearningScreen } from "@/components/learning/learning-screen";
import { SurfaceGate } from "@/components/ui/surface-gate";

export const metadata: Metadata = { title: "Learning" };

export default function LearningPage() {
  return (
    <SurfaceGate surface="learning" title="Learning">
      <LearningScreen />
    </SurfaceGate>
  );
}
