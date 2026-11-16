import type { Metadata } from "next";
import { AiScreen } from "@/components/ai/ai-screen";

export const metadata: Metadata = { title: "Unik AI" };

export default function AiPage() {
  return <AiScreen />;
}
