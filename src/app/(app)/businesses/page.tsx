import type { Metadata } from "next";
import { BusinessProfilesScreen } from "@/components/business-profiles/business-profiles-screen";

export const metadata: Metadata = {
  title: "Your businesses · Unikbiz",
  description:
    "Manage company profiles on India’s business community — set a primary listing, open CRM workspaces, and publish to the directory.",
};

export default function BusinessesPage() {
  return <BusinessProfilesScreen />;
}
