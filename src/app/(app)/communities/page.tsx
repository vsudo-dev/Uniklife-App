import type { Metadata } from "next";
import { CommunitiesScreen } from "@/components/communities/communities-screen";

export const metadata: Metadata = { title: "Communities" };

export default function CommunitiesPage() {
  return <CommunitiesScreen />;
}
