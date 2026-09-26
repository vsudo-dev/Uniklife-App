import { Suspense } from "react";
import type { Metadata } from "next";
import { MembershipScreen } from "@/components/growth/membership-screen";

export const metadata: Metadata = {
  title: "Membership",
  description: "Your Uniklife member level, the price of each level, and how to upgrade.",
};

export default function MembershipPage() {
  return (
    <Suspense>
      <MembershipScreen />
    </Suspense>
  );
}
