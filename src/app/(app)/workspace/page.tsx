import type { Metadata } from "next";
import { WorkspaceScreen } from "@/components/workspace/workspace-screen";

export const metadata: Metadata = {
  title: "Workspace",
  description: "Everything to run and grow your business — profile, marketplace, analytics, learning and more.",
};

export default function WorkspacePage() {
  return <WorkspaceScreen />;
}
