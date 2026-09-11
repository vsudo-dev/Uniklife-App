import type { Metadata } from "next";
import { ProgressPageBody } from "@/components/tracker/progress-page-body";

export const metadata: Metadata = { title: "Program" };

export default function ProgressPage() {
  return <ProgressPageBody />;
}
