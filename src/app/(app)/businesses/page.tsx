import type { Metadata } from "next";
import { BusinessProfilesScreen } from "@/components/business-profiles/business-profiles-screen";

export const metadata: Metadata = {
  title: "Business Profiles · Unikbiz",
  description: "Manage multiple businesses — each with its own workspace, feed, marketplace and CRM.",
};

export default function BusinessesPage() {
  return <BusinessProfilesScreen />;
}
