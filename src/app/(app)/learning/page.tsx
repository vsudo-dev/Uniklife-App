import type { Metadata } from "next";
import { LearningScreen } from "@/components/learning/learning-screen";

export const metadata: Metadata = { title: "Learning" };

export default function LearningPage() {
  return <LearningScreen />;
}
